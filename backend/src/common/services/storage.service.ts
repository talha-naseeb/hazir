import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';

export type StorageFolder = 'vault' | 'claims';

const MIME_TO_EXTENSION: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const ALLOWED_UPLOAD_MIME_TYPES = Object.keys(MIME_TO_EXTENSION);

export interface PresignedUploadResult {
  uploadUrl: string;
  storageKey: string;
  expiresIn: number;
  requiredHeaders: Record<string, string>;
}

export interface PresignedDownloadResult {
  downloadUrl: string;
  expiresIn: number;
}

export interface StoredObjectHead {
  contentLength: number | null;
  contentType: string | null;
  etag: string | null;
}

function sanitizeSegment(raw: string, label: string): string {
  const value = raw?.trim();
  if (!value || !/^[a-zA-Z0-9_-]{1,128}$/.test(value)) {
    throw new BadRequestException(`Invalid ${label} for storage path.`);
  }
  return value;
}

function sanitizeDownloadFileName(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[\r\n"\\/]+/g, '_')
    .replace(/[^\x20-\x7E]/g, '_')
    .trim()
    .slice(0, 140);
  return cleaned || null;
}

@Injectable()
export class StorageService {
  private client: S3Client | null = null;
  private clientFingerprint = '';

  constructor(private readonly config: ConfigService) {}

  private get settings() {
    const endpoint = this.config.get<string>('storage.endpoint')?.trim() || '';
    const region = this.config.get<string>('storage.region')?.trim() || 'auto';
    const bucket = this.config.get<string>('storage.bucket')?.trim() || '';
    const accessKeyId =
      this.config.get<string>('storage.accessKeyId')?.trim() || '';
    const secretAccessKey =
      this.config.get<string>('storage.secretAccessKey')?.trim() || '';
    const signedUrlTtlSeconds =
      this.config.get<number>('storage.signedUrlTtlSeconds') ?? 300;
    const maxFileBytes =
      this.config.get<number>('storage.maxFileBytes') ?? 10 * 1024 * 1024;
    return {
      endpoint,
      region,
      bucket,
      accessKeyId,
      secretAccessKey,
      signedUrlTtlSeconds,
      maxFileBytes,
    };
  }

  isConfigured(): boolean {
    const s = this.settings;
    const hasLocation = Boolean(s.endpoint) || s.region !== 'auto';
    return Boolean(
      hasLocation && s.bucket && s.accessKeyId && s.secretAccessKey,
    );
  }

  getMaxFileBytes(): number {
    return this.settings.maxFileBytes;
  }

  private getClientAndBucket(): {
    client: S3Client;
    bucket: string;
    ttl: number;
  } {
    const s = this.settings;
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'Private object storage is not configured on this server yet.',
      );
    }

    const fingerprint = `${s.endpoint}|${s.region}|${s.bucket}|${s.accessKeyId}`;
    if (!this.client || this.clientFingerprint !== fingerprint) {
      this.client = new S3Client({
        region: s.region,
        ...(s.endpoint ? { endpoint: s.endpoint, forcePathStyle: true } : {}),
        credentials: {
          accessKeyId: s.accessKeyId,
          secretAccessKey: s.secretAccessKey,
        },
      });
      this.clientFingerprint = fingerprint;
    }

    return {
      client: this.client,
      bucket: s.bucket,
      ttl: s.signedUrlTtlSeconds,
    };
  }

  validateUploadMetadata(mimeType: string, sizeBytes: number): string {
    const normalizedMime = mimeType?.trim().toLowerCase();
    const ext = MIME_TO_EXTENSION[normalizedMime];
    if (!ext) {
      throw new BadRequestException(
        `Unsupported file type "${mimeType}". Allowed types: ${ALLOWED_UPLOAD_MIME_TYPES.join(', ')}.`,
      );
    }
    const maxBytes = this.getMaxFileBytes();
    if (
      !Number.isFinite(sizeBytes) ||
      sizeBytes <= 0 ||
      sizeBytes > maxBytes
    ) {
      throw new BadRequestException(
        `File size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      );
    }
    return normalizedMime;
  }

  buildScopedKey(
    workspaceId: string,
    folder: StorageFolder,
    ownerUserId: string,
    mimeType: string,
  ): string {
    const normalizedMime = mimeType?.trim().toLowerCase();
    const ext = MIME_TO_EXTENSION[normalizedMime];
    if (!ext) {
      throw new BadRequestException(
        `Unsupported file type "${mimeType}". Allowed types: ${ALLOWED_UPLOAD_MIME_TYPES.join(', ')}.`,
      );
    }
    const safeWs = sanitizeSegment(workspaceId, 'workspaceId');
    const safeOwner = sanitizeSegment(ownerUserId, 'userId');
    return `workspaces/${safeWs}/${folder}/${safeOwner}/${randomUUID()}.${ext}`;
  }

  assertKeyInWorkspace(
    storageKey: string,
    workspaceId: string,
    expectedFolder?: StorageFolder,
  ): string {
    const key = storageKey?.trim();
    if (
      !key ||
      key.startsWith('/') ||
      key.includes('..') ||
      key.includes('\\')
    ) {
      throw new BadRequestException('Invalid storageKey.');
    }
    const safeWs = sanitizeSegment(workspaceId, 'workspaceId');
    const prefix = expectedFolder
      ? `workspaces/${safeWs}/${expectedFolder}/`
      : `workspaces/${safeWs}/`;
    if (!key.startsWith(prefix)) {
      throw new ForbiddenException(
        'storageKey does not belong to the active workspace.',
      );
    }
    return key;
  }

  async createPresignedUploadUrl(
    storageKey: string,
    contentType: string,
    contentLength: number,
  ): Promise<PresignedUploadResult> {
    const normalizedMime = this.validateUploadMetadata(
      contentType,
      contentLength,
    );
    const { client, bucket, ttl } = this.getClientAndBucket();
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: storageKey,
      ContentType: normalizedMime,
      ContentLength: contentLength,
    });
    const uploadUrl = await getSignedUrl(client, command, { expiresIn: ttl });
    return {
      uploadUrl,
      storageKey,
      expiresIn: ttl,
      requiredHeaders: {
        'Content-Type': normalizedMime,
      },
    };
  }

  async headObject(storageKey: string): Promise<StoredObjectHead> {
    const { client, bucket } = this.getClientAndBucket();
    try {
      const response = await client.send(
        new HeadObjectCommand({ Bucket: bucket, Key: storageKey }),
      );
      return {
        contentLength:
          typeof response.ContentLength === 'number'
            ? response.ContentLength
            : null,
        contentType: response.ContentType?.trim().toLowerCase() || null,
        etag: response.ETag || null,
      };
    } catch (error: any) {
      const status = error?.$metadata?.httpStatusCode;
      if (status === 404 || error?.name === 'NotFound' || error?.name === 'NoSuchKey') {
        throw new NotFoundException(
          'Uploaded file was not found in private storage. Please upload again.',
        );
      }
      throw error;
    }
  }

  async verifyUploadedObject(
    storageKey: string,
    workspaceId: string,
    expectedFolder: StorageFolder,
    expectedMimeType?: string | null,
  ): Promise<StoredObjectHead> {
    const safeKey = this.assertKeyInWorkspace(
      storageKey,
      workspaceId,
      expectedFolder,
    );
    const head = await this.headObject(safeKey);
    const maxBytes = this.getMaxFileBytes();
    if (head.contentLength !== null && head.contentLength > maxBytes) {
      throw new BadRequestException(
        `Uploaded file exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
      );
    }
    if (
      head.contentType &&
      !ALLOWED_UPLOAD_MIME_TYPES.includes(head.contentType)
    ) {
      throw new BadRequestException(
        `Uploaded file has disallowed content type "${head.contentType}".`,
      );
    }
    if (
      expectedMimeType &&
      head.contentType &&
      head.contentType !== expectedMimeType.trim().toLowerCase()
    ) {
      throw new BadRequestException(
        `Uploaded file content type "${head.contentType}" does not match declared "${expectedMimeType}".`,
      );
    }
    return head;
  }

  async createPresignedDownloadUrl(
    storageKey: string,
    fileName?: string | null,
    disposition: 'inline' | 'attachment' = 'inline',
  ): Promise<PresignedDownloadResult> {
    const { client, bucket, ttl } = this.getClientAndBucket();
    const safeName = sanitizeDownloadFileName(fileName);
    const contentDisposition = safeName
      ? `${disposition}; filename="${safeName}"`
      : disposition;
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: storageKey,
      ResponseContentDisposition: contentDisposition,
    });
    const downloadUrl = await getSignedUrl(client, command, { expiresIn: ttl });
    return { downloadUrl, expiresIn: ttl };
  }

  async deleteObject(storageKey: string): Promise<void> {
    const { client, bucket } = this.getClientAndBucket();
    await client.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: storageKey }),
    );
  }
}
