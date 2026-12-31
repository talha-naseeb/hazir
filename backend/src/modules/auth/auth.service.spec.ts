import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  SsoProviderType,
  WorkspaceStatus,
  WorkspaceType,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { encryptResetToken, hashResetCode } from './token.util';

const TEST_JWT_SECRET = 'unit-test-jwt-secret-at-least-32-chars';

function buildAuthService() {
  const prisma: any = {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    ssoConnection: {
      findFirst: jest.fn(),
    },
    passwordResetCode: {
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    membership: {
      findUnique: jest.fn(),
    },
    authSession: {
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb(prisma)),
  };

  const jwtService = {
    sign: jest.fn().mockReturnValue('signed-jwt-token'),
    verify: jest.fn(),
  };

  const configService = {
    get: jest.fn((key: string) => {
      if (key === 'jwt.secret') return TEST_JWT_SECRET;
      if (key === 'environment') return 'test';
      if (key === 'email.resetBaseUrl') return 'https://app.hazir.online/workspace/login';
      if (key === 'auth.accessTokenTtl') return '15m';
      return undefined;
    }),
  };

  const sessionService = {
    createSession: jest.fn(),
    rotate: jest.fn(),
    revoke: jest.fn(),
    revokeAllForUser: jest.fn(),
  };

  const audit = {
    record: jest.fn(),
  };

  const workspacesService = {
    ensureDefaultWorkspaceAndMembership: jest.fn(),
    requireMembership: jest.fn(),
  };

  const queue = {
    enqueue: jest.fn(),
  };

  const service = new AuthService(
    prisma as any,
    jwtService as any,
    configService as any,
    sessionService as any,
    audit as any,
    workspacesService as any,
    queue as any,
  );

  return {
    service,
    prisma,
    jwtService,
    configService,
    sessionService,
    audit,
    queue,
  };
}

describe('AuthService (W1 SSO enforcement & W4 non-enumerating discover)', () => {
  const passwordHash = bcrypt.hashSync('Password123!', 4);

  describe('W4: discover', () => {
    it('returns passwordAllowed: true and empty workspaces for malformed emails without querying DB', async () => {
      const { service, prisma } = buildAuthService();

      for (const email of ['not-an-email', 'missing-domain@', '   ']) {
        const res = await service.discover(email);
        expect(res).toEqual({ passwordAllowed: true, workspaces: [] });
      }

      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(prisma.ssoConnection.findFirst).not.toHaveBeenCalled();
    });

    it('queries only verified enforced active-workspace SSO by normalized domain and omits workspace id', async () => {
      const { service, prisma } = buildAuthService();
      prisma.ssoConnection.findFirst.mockResolvedValue({
        provider: SsoProviderType.MICROSOFT,
        workspace: {
          name: 'Nova Labs',
          type: WorkspaceType.BUSINESS,
        },
      });

      const res = await service.discover('  Anyone@NovaLabs.SA ');

      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(prisma.ssoConnection.findFirst).toHaveBeenCalledWith({
        where: {
          domain: 'novalabs.sa',
          enforced: true,
          status: 'VERIFIED',
          workspace: { status: WorkspaceStatus.ACTIVE },
        },
        include: {
          workspace: { select: { name: true, type: true } },
        },
      });
      expect(res).toEqual({
        passwordAllowed: false,
        workspaces: [
          {
            name: 'Nova Labs',
            type: WorkspaceType.BUSINESS,
            ssoRequired: true,
            provider: SsoProviderType.MICROSOFT,
          },
        ],
      });
      expect(res.workspaces[0]).not.toHaveProperty('id');
    });

    it('returns passwordAllowed: true and workspaces: [] when domain has no verified enforced SSO', async () => {
      const { service, prisma } = buildAuthService();
      prisma.ssoConnection.findFirst.mockResolvedValue(null);

      const res = await service.discover('teammate@acme.sa');

      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(res).toEqual({ passwordAllowed: true, workspaces: [] });
    });
  });

  describe('W1: enforced SSO blocks password & reset flows', () => {
    it('blocks changePassword with ForbiddenException when user has active membership in SSO-enforced workspace', async () => {
      const { service, prisma, sessionService } = buildAuthService();
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'teammate@acme.sa',
        passwordHash,
        isActive: true,
      });
      prisma.ssoConnection.findFirst.mockResolvedValue({
        provider: SsoProviderType.MICROSOFT,
        workspaceId: 'ws-nova',
      });

      await expect(
        service.changePassword(
          'user-1',
          'sess-1',
          { currentPassword: 'Password123!', newPassword: 'NewPassword456!' },
          {},
        ),
      ).rejects.toThrow(
        new ForbiddenException(
          'Password login is disabled because MICROSOFT SSO is enforced for your workspace.',
        ),
      );

      expect(prisma.ssoConnection.findFirst).toHaveBeenCalledWith({
        where: {
          enforced: true,
          workspace: {
            memberships: {
              some: { userId: 'user-1', status: 'ACTIVE' },
            },
          },
        },
        select: { provider: true, workspaceId: true },
      });
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(sessionService.revokeAllForUser).not.toHaveBeenCalled();
    });

    it('blocks forgotPassword with ForbiddenException for active SSO-enforced user without enqueuing email or code', async () => {
      const { service, prisma, queue } = buildAuthService();
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'teammate@acme.sa',
        fullName: 'Teammate',
        passwordHash,
        isActive: true,
      });
      prisma.ssoConnection.findFirst.mockResolvedValue({
        provider: SsoProviderType.GOOGLE,
        workspaceId: 'ws-nova',
      });

      await expect(
        service.forgotPassword({ email: 'teammate@acme.sa' }),
      ).rejects.toThrow(
        new ForbiddenException(
          'Password login is disabled because GOOGLE SSO is enforced for your workspace.',
        ),
      );

      expect(prisma.passwordResetCode.upsert).not.toHaveBeenCalled();
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('preserves NotFoundException (404) on forgotPassword for unknown or inactive emails', async () => {
      const { service, prisma } = buildAuthService();
      prisma.user.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.forgotPassword({ email: 'missing@acme.sa' }),
      ).rejects.toThrow(NotFoundException);

      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'user-inactive',
        email: 'inactive@acme.sa',
        isActive: false,
      });

      await expect(
        service.forgotPassword({ email: 'inactive@acme.sa' }),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.ssoConnection.findFirst).not.toHaveBeenCalled();
    });

    it('blocks resetPasswordWithToken with ForbiddenException after token/active/pwdFp checks', async () => {
      const { service, prisma, jwtService, sessionService } = buildAuthService();
      const token = encryptResetToken('raw-reset-jwt', TEST_JWT_SECRET);

      // Expired token still throws UnauthorizedException before SSO check
      const expiredErr = new Error('jwt expired');
      expiredErr.name = 'TokenExpiredError';
      jwtService.verify.mockImplementationOnce(() => {
        throw expiredErr;
      });
      await expect(
        service.resetPasswordWithToken({ token, newPassword: 'NewPassword456!' }),
      ).rejects.toThrow(
        new UnauthorizedException('Reset link has expired.'),
      );
      expect(prisma.ssoConnection.findFirst).not.toHaveBeenCalled();

      // Already-used token (pwdFp mismatch) still throws UnauthorizedException before SSO check
      jwtService.verify.mockReturnValueOnce({
        sub: 'user-1',
        purpose: 'PASSWORD_RESET',
        pwdFp: 'old-fingerpr',
      });
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'user-1',
        email: 'teammate@acme.sa',
        passwordHash,
        isActive: true,
      });
      await expect(
        service.resetPasswordWithToken({ token, newPassword: 'NewPassword456!' }),
      ).rejects.toThrow(
        new UnauthorizedException('Reset link has already been used.'),
      );
      expect(prisma.ssoConnection.findFirst).not.toHaveBeenCalled();

      // Valid unused token is blocked with ForbiddenException when SSO is enforced
      jwtService.verify.mockReturnValueOnce({
        sub: 'user-1',
        purpose: 'PASSWORD_RESET',
        pwdFp: passwordHash.slice(-12),
      });
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'user-1',
        email: 'teammate@acme.sa',
        passwordHash,
        isActive: true,
      });
      prisma.ssoConnection.findFirst.mockResolvedValueOnce({
        provider: SsoProviderType.MICROSOFT,
        workspaceId: 'ws-nova',
      });

      await expect(
        service.resetPasswordWithToken({ token, newPassword: 'NewPassword456!' }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(sessionService.revokeAllForUser).not.toHaveBeenCalled();
    });

    it('blocks resetPasswordWithCode with ForbiddenException after code/same-password checks without consuming the code', async () => {
      const { service, prisma, sessionService } = buildAuthService();
      const validCode = '483920';
      const codeRecord = {
        id: 'prc-1',
        userId: 'user-1',
        codeHash: hashResetCode('user-1', validCode),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        attempts: 0,
        consumedAt: null,
      };
      const userRecord = {
        id: 'user-1',
        email: 'teammate@acme.sa',
        passwordHash,
        isActive: true,
      };

      // Wrong code still yields anti-oracle 401 before SSO check
      prisma.user.findUnique.mockResolvedValueOnce(userRecord);
      prisma.passwordResetCode.findUnique.mockResolvedValueOnce(codeRecord);
      await expect(
        service.resetPasswordWithCode({
          email: 'teammate@acme.sa',
          code: '000000',
          newPassword: 'NewPassword456!',
        }),
      ).rejects.toThrow(
        new UnauthorizedException('The reset code is invalid or has expired.'),
      );
      expect(prisma.ssoConnection.findFirst).not.toHaveBeenCalled();

      // Same password still yields 400 before SSO check
      prisma.user.findUnique.mockResolvedValueOnce(userRecord);
      prisma.passwordResetCode.findUnique.mockResolvedValueOnce(codeRecord);
      await expect(
        service.resetPasswordWithCode({
          email: 'teammate@acme.sa',
          code: validCode,
          newPassword: 'Password123!',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.ssoConnection.findFirst).not.toHaveBeenCalled();

      // Valid code + different password throws ForbiddenException BEFORE consuming the code
      prisma.user.findUnique.mockResolvedValueOnce(userRecord);
      prisma.passwordResetCode.findUnique.mockResolvedValueOnce(codeRecord);
      prisma.ssoConnection.findFirst.mockResolvedValueOnce({
        provider: SsoProviderType.MICROSOFT,
        workspaceId: 'ws-nova',
      });

      await expect(
        service.resetPasswordWithCode({
          email: 'teammate@acme.sa',
          code: validCode,
          newPassword: 'NewPassword456!',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.passwordResetCode.updateMany).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(sessionService.revokeAllForUser).not.toHaveBeenCalled();
    });
  });
});
