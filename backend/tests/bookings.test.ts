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

describe('Bookings and seat management', () => {
  it('books tickets, calculates total price, decreases seats, and lists user bookings', async () => {
    const app = createApp();
    const adminToken = await registerAndLogin(app, 'admin@example.com', 'admin');
    const userToken = await registerAndLogin(app, 'buyer@example.com', 'user');

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        event_code: 'BK-01',
        name: 'Symphony Night',
        venue: 'NCPA',
        category: 'concert',
        event_date: '2027-10-10T19:00:00Z',
        ticket_price: 500,
        seats_available: 20,
      });

    const eventId = created.body.id;

    const bookRes = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 3 });

    expect(bookRes.status).toBe(201);
    expect(bookRes.body.tickets).toBe(3);
    expect(bookRes.body.total_price).toBe(1500);
    expect(bookRes.body.status).toBe('confirmed');
    expect(bookRes.body.seats_available).toBe(17);

    const myBookings = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(myBookings.status).toBe(200);
    expect(myBookings.body.length).toBe(1);
  });

  it('rejects invalid ticket counts, exceeding seats, and past events without mutating seats', async () => {
    const app = createApp();
    const adminToken = await registerAndLogin(app, 'admin@example.com', 'admin');
    const userToken = await registerAndLogin(app, 'buyer2@example.com', 'user');

    const upcoming = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        event_code: 'BK-02',
        name: 'Comedy Show',
        venue: 'Auditorium',
        category: 'theatre',
        event_date: '2027-11-10T19:00:00Z',
        ticket_price: 400,
        seats_available: 5,
      });

    const past = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        event_code: 'BK-PAST',
        name: 'Old Meetup',
        venue: 'Hall B',
        category: 'conference',
        event_date: '2020-01-01T10:00:00Z',
        ticket_price: 300,
        seats_available: 50,
      });

    const zeroRes = await request(app)
      .post(`/api/events/${upcoming.body.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 0 });
    expect(zeroRes.status).toBe(400);

    const overRes = await request(app)
      .post(`/api/events/${upcoming.body.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 6 });
    expect(overRes.status).toBe(400);

    const pastRes = await request(app)
      .post(`/api/events/${past.body.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(pastRes.status).toBe(400);

    const list = await request(app)
      .get('/api/events')
      .set('Authorization', `Bearer ${userToken}`);
    const comedy = list.body.find((e: { id: number }) => e.id === upcoming.body.id);
    expect(comedy.seats_available).toBe(5);
  });

  it('allows admin to add seats and allows booking owner to cancel once before event starts', async () => {
    const app = createApp();
    const adminToken = await registerAndLogin(app, 'admin@example.com', 'admin');
    const ownerToken = await registerAndLogin(app, 'owner@example.com', 'user');
    const otherToken = await registerAndLogin(app, 'other@example.com', 'user');

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        event_code: 'BK-03',
        name: 'Design Conf',
        venue: 'Convention Center',
        category: 'conference',
        event_date: '2027-12-10T09:00:00Z',
        ticket_price: 1000,
        seats_available: 10,
      });

    const eventId = created.body.id;

    const addSeatsRes = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 15 });
    expect(addSeatsRes.status).toBe(200);
    expect(addSeatsRes.body.seats_available).toBe(25);

    const booked = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ tickets: 4 });
    const bookingId = booked.body.id;

    const otherCancel = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherCancel.status).toBe(403);

    const firstCancel = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(firstCancel.status).toBe(200);
    expect(firstCancel.body.status).toBe('cancelled');
    expect(firstCancel.body.seats_available).toBe(25);

    const secondCancel = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(secondCancel.status).toBe(400);
  });
});