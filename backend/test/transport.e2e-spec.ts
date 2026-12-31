import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './utils/test-app';
import { resetDatabase, testPrisma } from './utils/test-db';

describe('HTTP transport limits (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    await resetDatabase();
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await testPrisma.$disconnect();
  });

  it('returns 200 and operational status on GET /api', async () => {
    const response = await request(app.getHttpServer()).get('/api');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
  });

  // R7 API versioning: canonical /api/v1 plus legacy unversioned alias.
  it('serves health on canonical /api/v1 and legacy /api alike', async () => {
    for (const path of [
      '/api',
      '/api/v1',
      '/api/health/live',
      '/api/v1/health/live',
      '/api/health/ready',
      '/api/v1/health/ready',
    ]) {
      const response = await request(app.getHttpServer()).get(path);
      expect(response.status).toBe(200);
    }
  });

  it('routes protected resources on both prefixes (401, not 404)', async () => {
    for (const path of ['/api/employees', '/api/v1/employees']) {
      const response = await request(app.getHttpServer()).get(path);
      expect(response.status).toBe(401);
    }
  });

  it('does not invent other versions (/api/v2 is 404)', async () => {
    const response = await request(app.getHttpServer()).get('/api/v2/health/live');
    expect(response.status).toBe(404);
  });

  it('rejects a JSON body larger than 100 kB with 413', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'a@b.c', password: 'x'.repeat(150_000) });
    expect(response.status).toBe(413);
  });
});
