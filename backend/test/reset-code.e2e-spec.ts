import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './utils/test-app';
import { resetDatabase, testPrisma } from './utils/test-db';
import { createUser, TEST_PASSWORD } from './utils/fixtures';

const EMAIL = 'reset.code@macqhr.sa';
const NEW_PASSWORD = 'NewPassword123!';

describe('Password reset 6-digit code (e2e)', () => {
  let app: INestApplication;
  let userId: string;

  const forgot = () =>
    request(app.getHttpServer()).post('/api/auth/forgot-password').send({ email: EMAIL });
  const redeem = (code: string, newPassword = NEW_PASSWORD, email = EMAIL) =>
    request(app.getHttpServer())
      .post('/api/auth/reset-password-code')
      .send({ email, code, newPassword });
  const wrongCodeFor = (code: string) => (code === '000000' ? '000001' : '000000');

  beforeAll(async () => {
    await resetDatabase();
    const user = await createUser(testPrisma, { email: EMAIL });
    userId = user.id;
    app = await createTestApp();
  });

  afterAll(async () => {
    if (app) await app.close();
    await testPrisma.$disconnect();
  });

  it('issues a 6-digit code, stores only its hash, emails code not raw token block', async () => {
    const res = await forgot().expect(201);
    // Non-production convenience returns the code (same guard as resetToken).
    expect(res.body.resetCode).toMatch(/^\d{6}$/);

    const record = await testPrisma.passwordResetCode.findUnique({ where: { userId } });
    expect(record).not.toBeNull();
    expect(record!.codeHash).not.toContain(res.body.resetCode);
    expect(record!.attempts).toBe(0);
    expect(record!.consumedAt).toBeNull();

    const outbox = await testPrisma.integrationOutboxEvent.findFirst({
      where: { eventType: 'AUTH_PASSWORD_RESET_EMAIL' },
      orderBy: { createdAt: 'desc' },
    });
    const payload = outbox!.payloadJson as { message: string; html: string };
    const grouped = `${res.body.resetCode.slice(0, 3)} ${res.body.resetCode.slice(3)}`;
    expect(payload.html).toContain(grouped);
    expect(payload.message).toContain(grouped);
    expect(payload.html).not.toContain('Reset Token (for Mobile App)');
    expect(payload.message).not.toContain('Reset Token (for Mobile App)');
    // Token appears only inside the web reset link, once per body.
    expect(payload.html.split(res.body.resetToken)).toHaveLength(2);
    expect(payload.message.split(res.body.resetToken)).toHaveLength(2);
  });

  it('rejects a wrong code and counts the attempt', async () => {
    const res = await forgot().expect(201);
    await redeem(wrongCodeFor(res.body.resetCode)).expect(401);
    const record = await testPrisma.passwordResetCode.findUnique({ where: { userId } });
    expect(record!.attempts).toBe(1);
    expect(record!.consumedAt).toBeNull();
  });

  it('invalidates the code after 5 wrong attempts', async () => {
    const res = await forgot().expect(201);
    const wrong = wrongCodeFor(res.body.resetCode);
    for (let i = 0; i < 5; i += 1) {
      await redeem(wrong).expect(401);
    }
    // Even the correct code is now refused.
    await redeem(res.body.resetCode).expect(401);
    const record = await testPrisma.passwordResetCode.findUnique({ where: { userId } });
    expect(record!.attempts).toBe(5);
  });

  it('new request invalidates the previous code', async () => {
    const first = await forgot().expect(201);
    const second = await forgot().expect(201);
    if (first.body.resetCode !== second.body.resetCode) {
      await redeem(first.body.resetCode).expect(401);
    }
    await redeem(second.body.resetCode).expect(201);
  });

  it('correct code resets the password and cannot be reused', async () => {
    const res = await forgot().expect(201);
    await redeem(res.body.resetCode, 'AnotherPassword123!').expect(201);
    await redeem(res.body.resetCode, 'ThirdPassword123!').expect(401);

    // New password works, old fixture password does not.
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: EMAIL, password: 'AnotherPassword123!' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: EMAIL, password: TEST_PASSWORD })
      .expect(401);
  });

  it('rejects an expired code', async () => {
    const res = await forgot().expect(201);
    await testPrisma.passwordResetCode.update({
      where: { userId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await redeem(res.body.resetCode).expect(401);
  });

  it('explicit not-found for unknown email on forgot-password (Talha decision 2026-12-31)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@macqhr.sa' })
      .expect(404);
    expect(res.body.message).toContain('No account found for this email');
  });

  it('generic failure for unknown email on code redeem (no account oracle)', async () => {
    const res = await redeem('123456', NEW_PASSWORD, 'nobody@macqhr.sa').expect(401);
    expect(res.body.message).toContain('invalid or has expired');
  });

  it('web token-link flow encrypts the token, verifies via POST, and resets the password', async () => {
    const res = await forgot().expect(201);
    expect(res.body.resetToken).not.toContain('eyJ');
    expect(res.body.resetToken).not.toContain('.');

    const verified = await request(app.getHttpServer())
      .post('/api/auth/verify-reset-token')
      .send({ token: res.body.resetToken })
      .expect(201);
    expect(verified.body).toEqual({ valid: true, email: EMAIL });

    await request(app.getHttpServer())
      .post('/api/auth/verify-reset-token')
      .send({ token: `${res.body.resetToken.slice(0, -2)}AA` })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/auth/reset-password')
      .send({ token: res.body.resetToken, newPassword: 'LinkPassword123!' })
      .expect(201);
    const reused = await request(app.getHttpServer())
      .post('/api/auth/verify-reset-token')
      .send({ token: res.body.resetToken })
      .expect(401);
    expect(reused.body.message).toContain('already been used');
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: EMAIL, password: 'LinkPassword123!' })
      .expect(201);
  });
});
