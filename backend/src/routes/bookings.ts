import { Router, Request, Response } from 'express';
import Database from 'better-sqlite3';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { EventRow } from './events.js';

export interface BookingRow {
  id: number;
  user_id: number;
  event_id: number;
  tickets: number;
  total_price: number;
  status: 'confirmed' | 'cancelled';
  booked_at: string;
}

export function createBookingsRouter(db: Database.Database) {
  const router = Router();
  router.use(requireAuth);

  router.post('/events/:id/book', (req: Request, res: Response) => {
    const eventId = Number(req.params.id);
    const tickets = req.body?.tickets;
    const userId = req.user!.id;

    if (typeof tickets !== 'number' || !Number.isInteger(tickets) || tickets < 1) {
      return res.status(400).json({ error: 'Tickets must be a whole number of at least 1' });
    }

    const runBooking = db.transaction(() => {
      const event = db
        .prepare('SELECT * FROM events WHERE id = ?')
        .get(eventId) as EventRow | undefined;

      if (!event) {
        return { status: 404 as const, body: { error: 'Event not found' } };
      }

      if (new Date(event.event_date).getTime() <= Date.now()) {
        return { status: 400 as const, body: { error: 'Cannot book past or started events' } };
      }

      if (tickets > event.seats_available) {
        return { status: 400 as const, body: { error: 'Not enough seats available' } };
      }

      const nextSeats = event.seats_available - tickets;
      const totalPrice = event.ticket_price * tickets;

      db.prepare('UPDATE events SET seats_available = ? WHERE id = ?').run(nextSeats, eventId);

      const info = db
        .prepare(
          `INSERT INTO bookings (user_id, event_id, tickets, total_price, status)
           VALUES (?, ?, ?, ?, 'confirmed')`
        )
        .run(userId, eventId, tickets, totalPrice);

      const booking = db
        .prepare('SELECT * FROM bookings WHERE id = ?')
        .get(Number(info.lastInsertRowid)) as BookingRow;

      return {
        status: 201 as const,
        body: {
          ...booking,
          seats_available: nextSeats,
        },
      };
    });

    const result = runBooking();
    return res.status(result.status).json(result.body);
  });

  router.post('/events/:id/add-seats', requireAdmin, (req: Request, res: Response) => {
    const eventId = Number(req.params.id);
    const seats = req.body?.seats;

    if (typeof seats !== 'number' || !Number.isInteger(seats) || seats < 1) {
      return res.status(400).json({ error: 'Seats must be a whole number of at least 1' });
    }

    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as
      | EventRow
      | undefined;

    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const nextSeats = event.seats_available + seats;
    db.prepare('UPDATE events SET seats_available = ? WHERE id = ?').run(nextSeats, eventId);

    const updated = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as EventRow;
    return res.status(200).json(updated);
  });

  router.get('/bookings/me', (req: Request, res: Response) => {
    const userId = req.user!.id;
    const rows = db
      .prepare(
        `SELECT b.*, e.name AS event_name, e.event_code, e.venue, e.event_date
         FROM bookings b
         JOIN events e ON e.id = b.event_id
         WHERE b.user_id = ?
         ORDER BY b.id DESC`
      )
      .all(userId);

    return res.status(200).json(rows);
  });

  router.post('/bookings/:id/cancel', (req: Request, res: Response) => {
    const bookingId = Number(req.params.id);
    const userId = req.user!.id;

    const runCancel = db.transaction(() => {
      const booking = db
        .prepare('SELECT * FROM bookings WHERE id = ?')
        .get(bookingId) as BookingRow | undefined;

      if (!booking) {
        return { status: 404 as const, body: { error: 'Booking not found' } };
      }

      if (booking.user_id !== userId) {
        return { status: 403 as const, body: { error: 'Only the booking owner can cancel' } };
      }

      if (booking.status === 'cancelled') {
        return { status: 400 as const, body: { error: 'Booking is already cancelled' } };
      }

      const event = db
        .prepare('SELECT * FROM events WHERE id = ?')
        .get(booking.event_id) as EventRow | undefined;

      if (!event) {
        return { status: 404 as const, body: { error: 'Associated event not found' } };
      }

      if (new Date(event.event_date).getTime() <= Date.now()) {
        return {
          status: 400 as const,
          body: { error: 'Cannot cancel after the event has started' },
        };
      }

      const restoredSeats = event.seats_available + booking.tickets;
      db.prepare('UPDATE events SET seats_available = ? WHERE id = ?').run(
        restoredSeats,
        event.id
      );
      db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(bookingId);

      const updatedBooking = db
        .prepare('SELECT * FROM bookings WHERE id = ?')
        .get(bookingId) as BookingRow;

      return {
        status: 200 as const,
        body: {
          ...updatedBooking,
          seats_available: restoredSeats,
        },
      };
    });

    const result = runCancel();
    return res.status(result.status).json(result.body);
  });

  return router;
}