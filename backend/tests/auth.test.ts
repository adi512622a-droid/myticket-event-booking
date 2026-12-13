import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('Auth endpoints', () => {
  it('registers a new user and returns 201', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'test@example.com', password: 'Password123!' });

    expect(res.status).toBe(201);
    expect(res.body.email).toBe('test@example.com');
  });

  it('rejects duplicate email registration with 409', async () => {
    const app = createApp();
    await request(app)
      .post('/api/auth/register')
      .send({ email: 'dup@example.com', password: 'Password123!' });

    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'dup@example.com', password: 'Password123!' });

    expect(res.status).toBe(409);
  });

  it('logs in a valid user and returns a JWT token', async () => {
    const app = createApp();
    await request(app)
      .post('/api/auth/register')
      .send({ email: 'login@example.com', password: 'Password123!' });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'login@example.com', password: 'Password123!' });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user.email).toBe('login@example.com');
  });

  it('rejects invalid credentials with 401', async () => {
    const app = createApp();
    await request(app)
      .post('/api/auth/register')
      .send({ email: 'wrongpass@example.com', password: 'Password123!' });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'wrongpass@example.com', password: 'NotThePassword' });

    expect(res.status).toBe(401);
  });
});
