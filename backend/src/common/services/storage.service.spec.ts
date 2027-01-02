import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service';

function makeConfig(overrides: Record<string, unknown> = {}): ConfigService {
  const values: Record<string, unknown> = {
    'storage.endpoint': 'https://abc123.r2.cloudflarestorage.com',
    'storage.region': 'auto',
    'storage.bucket': 'hazir-private-vault',
    'storage.accessKeyId': 'test-key',
    'storage.secretAccessKey': 'test-secret',
    'storage.signedUrlTtlSeconds': 300,
    'storage.maxFileBytes': 10 * 1024 * 1024,
    ...overrides,
  };
  return {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('StorageService', () => {
  it('reports configured when endpoint, bucket, and credentials exist', () => {
    const svc = new StorageService(makeConfig());
    expect(svc.isConfigured()).toBe(true);
  });

  it('reports configured for AWS S3 with blank endpoint and regional name', () => {
    const svc = new StorageService(
      makeConfig({ 'storage.endpoint': '', 'storage.region': 'me-central-1' }),
    );
    expect(svc.isConfigured()).toBe(true);
  });

  it('reports unconfigured and throws 503 when credentials are missing', async () => {
    const svc = new StorageService(makeConfig({ 'storage.accessKeyId': '' }));
    expect(svc.isConfigured()).toBe(false);
    await expect(
      svc.createPresignedUploadUrl(
        'workspaces/ws-1/vault/u-1/file.pdf',
        'application/pdf',
        1024,
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('validates allowed MIME types and file size bounds', () => {
    const svc = new StorageService(makeConfig());
    expect(svc.validateUploadMetadata('APPLICATION/PDF', 2048)).toBe(
      'application/pdf',
    );
    expect(() =>
      svc.validateUploadMetadata('text/html', 2048),
    ).toThrow(BadRequestException);
    expect(() =>
      svc.validateUploadMetadata('image/svg+xml', 2048),
    ).toThrow(BadRequestException);
    expect(() =>
      svc.validateUploadMetadata('application/pdf', 0),
    ).toThrow(BadRequestException);
    expect(() =>
      svc.validateUploadMetadata('application/pdf', 20 * 1024 * 1024),
    ).toThrow(BadRequestException);
  });

  it('builds tenant-isolated scoped keys using MIME extension (never trusting user filename)', () => {
    const svc = new StorageService(makeConfig());
    const key = svc.buildScopedKey('ws_1', 'vault', 'usr_42', 'application/pdf');
    expect(key).toMatch(/^workspaces\/ws_1\/vault\/usr_42\/[0-9a-f-]+\.pdf$/);
    expect(() =>
      svc.buildScopedKey('../evil', 'vault', 'usr_42', 'application/pdf'),
    ).toThrow(BadRequestException);
  });

  it('rejects cross-tenant and traversal storage keys', () => {
    const svc = new StorageService(makeConfig());
    expect(
      svc.assertKeyInWorkspace('workspaces/ws-1/vault/u-1/a.pdf', 'ws-1', 'vault'),
    ).toBe('workspaces/ws-1/vault/u-1/a.pdf');
    expect(() =>
      svc.assertKeyInWorkspace('workspaces/ws-2/vault/u-1/a.pdf', 'ws-1', 'vault'),
    ).toThrow(ForbiddenException);
    expect(() =>
      svc.assertKeyInWorkspace('workspaces/ws-1/claims/u-1/a.pdf', 'ws-1', 'vault'),
    ).toThrow(ForbiddenException);
    expect(() =>
      svc.assertKeyInWorkspace('workspaces/ws-1/vault/../other.pdf', 'ws-1', 'vault'),
    ).toThrow(BadRequestException);
  });

  it('creates real presigned PUT and GET URLs scoped to R2 endpoint', async () => {
    const svc = new StorageService(makeConfig());
    const key = 'workspaces/ws-1/vault/u-1/test.pdf';
    const up = await svc.createPresignedUploadUrl(key, 'application/pdf', 1234);
    expect(up.storageKey).toBe(key);
    expect(up.expiresIn).toBe(300);
    expect(up.uploadUrl).toContain('r2.cloudflarestorage.com');
    expect(up.uploadUrl).toContain('X-Amz-Signature=');

    const down = await svc.createPresignedDownloadUrl(key, 'iqama "copy".pdf', 'inline');
    expect(down.expiresIn).toBe(300);
    expect(down.downloadUrl).toContain('r2.cloudflarestorage.com');
    expect(down.downloadUrl).toContain('X-Amz-Signature=');
  });
});
