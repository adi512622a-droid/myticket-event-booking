import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

async function registerAndLogin(
  app: ReturnType<typeof createApp>,
  email: string,
  role: 'user' | 'admin' = 'user'
) {
  await request(app)
    .post('/api/auth/register')
    .send({ email, password: 'Password123!', role });
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Password123!' });
  return res.body.token as string;
}

describe('Events endpoints', () => {
  it('allows an admin to create an event and rejects non-admin users', async () => {
    const app = createApp();
    const userToken = await registerAndLogin(app, 'user@example.com', 'user');
    const adminToken = await registerAndLogin(app, 'admin@example.com', 'admin');

    const forbidden = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        event_code: 'EVT-101',
        name: 'Indie Rock Night',
        venue: 'Blue Frog',
        category: 'concert',
        event_date: '2027-05-10T19:00:00Z',
        ticket_price: 1500,
        seats_available: 100,
      });
    expect(forbidden.status).toBe(403);

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        event_code: 'EVT-101',
        name: 'Indie Rock Night',
        venue: 'Blue Frog',
        category: 'concert',
        event_date: '2027-05-10T19:00:00Z',
        ticket_price: 1500,
        seats_available: 100,
      });
    expect(created.status).toBe(201);
    expect(created.body.event_code).toBe('EVT-101');
  });

  it('rejects duplicate event codes on create with 409', async () => {
    const app = createApp();
    const adminToken = await registerAndLogin(app, 'admin@example.com', 'admin');

    const payload = {
      event_code: 'EVT-DUP',
      name: 'Tech Summit',
      venue: 'Expo Hall',
      category: 'conference',
      event_date: '2027-06-15T10:00:00Z',
      ticket_price: 2500,
      seats_available: 200,
    };

    await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload);

    const duplicate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...payload, name: 'Tech Summit Day 2' });

    expect(duplicate.status).toBe(409);
  });

  it('lists upcoming events and supports searching by category and price range', async () => {
    const app = createApp();
    const userToken = await registerAndLogin(app, 'viewer@example.com', 'user');
    const adminToken = await registerAndLogin(app, 'admin@example.com', 'admin');

    await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        event_code: 'SP-01',
        name: 'City Derby',
        venue: 'National Stadium',
        category: 'sports',
        event_date: '2027-08-01T17:00:00Z',
        ticket_price: 800,
        seats_available: 500,
      });

    await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        event_code: 'TH-01',
        name: 'Midnight Play',
        venue: 'Prithvi Stage',
        category: 'theatre',
        event_date: '2027-08-05T20:00:00Z',
        ticket_price: 1200,
        seats_available: 80,
      });

    const listRes = await request(app)
      .get('/api/events')
      .set('Authorization', `Bearer ${userToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.length).toBe(2);

    const searchRes = await request(app)
      .get('/api/events/search?category=sports&maxPrice=1000')
      .set('Authorization', `Bearer ${userToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.length).toBe(1);
    expect(searchRes.body[0].event_code).toBe('SP-01');
  });

  it('allows admin to update and delete an event', async () => {
    const app = createApp();
    const adminToken = await registerAndLogin(app, 'admin@example.com', 'admin');

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        event_code: 'UPD-01',
        name: 'Old Name',
        venue: 'Hall A',
        category: 'concert',
        event_date: '2027-09-01T18:00:00Z',
        ticket_price: 1000,
        seats_available: 50,
      });

    const eventId = created.body.id;

    const updated = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'New Name', ticket_price: 1250 });
    expect(updated.status).toBe(200);
    expect(updated.body.name).toBe('New Name');
    expect(updated.body.ticket_price).toBe(1250);

    const deleted = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleted.status).toBe(200);
  });
});