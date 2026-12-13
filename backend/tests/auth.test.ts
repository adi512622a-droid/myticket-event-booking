import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('POST /api/auth/register', () => {
  it('registers a new user and returns 201', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'test@example.com', password: 'Password123!' });

    expect(res.status).toBe(201);
    expect(res.body.email).toBe('test@example.com');
  });
});
