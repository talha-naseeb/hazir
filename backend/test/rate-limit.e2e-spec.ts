import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './utils/test-app';
import { resetDatabase, testPrisma } from './utils/test-db';
import { createUser } from './utils/fixtures';

// Must match @Throttle on POST /auth/login in auth.controller.ts.
const LOGIN_LIMIT_PER_MINUTE = 20;

describe('Sign-in rate limiting (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.THROTTLE_DISABLED = 'false';
    await resetDatabase();
    await createUser(testPrisma);
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await testPrisma.$disconnect();
  });

  it(`returns 429 once the ${LOGIN_LIMIT_PER_MINUTE}-per-minute sign-in limit is exceeded`, async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt <= LOGIN_LIMIT_PER_MINUTE; attempt += 1) {
      const response = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'test.employee@macqhr.sa', password: 'wrong-password' });
      statuses.push(response.status);
    }
    // Account lockout may kick in after repeated failures, but none of the
    // in-budget attempts may be throttled; the first over-budget one must be.
    expect(statuses.slice(0, LOGIN_LIMIT_PER_MINUTE)).not.toContain(429);
    expect(statuses[LOGIN_LIMIT_PER_MINUTE]).toBe(429);
  });
});
