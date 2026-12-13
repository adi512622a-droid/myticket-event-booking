import { Router, Request, Response } from 'express';
import Database from 'better-sqlite3';
import { requireAuth, requireAdmin } from '../middleware/auth.js';

export interface EventRow {
  id: number;
  event_code: string;
  name: string;
  venue: string;
  category: string;
  event_date: string;
  ticket_price: number;
  seats_available: number;
  created_at: string;
}

export function createEventsRouter(db: Database.Database) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req: Request, res: Response) => {
    const nowIso = new Date().toISOString();
    const includePast = req.query.includePast === 'true';

    const rows = includePast
      ? (db.prepare('SELECT * FROM events ORDER BY event_date ASC').all() as EventRow[])
      : (db
          .prepare('SELECT * FROM events WHERE event_date >= ? ORDER BY event_date ASC')
          .all(nowIso) as EventRow[]);

    return res.status(200).json(rows);
  });

  router.get('/search', (req: Request, res: Response) => {
    const { name, venue, category, startDate, endDate, minPrice, maxPrice } = req.query;
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (typeof name === 'string' && name.trim()) {
      conditions.push('LOWER(name) LIKE ?');
      params.push(`%${name.trim().toLowerCase()}%`);
    }
    if (typeof venue === 'string' && venue.trim()) {
      conditions.push('LOWER(venue) LIKE ?');
      params.push(`%${venue.trim().toLowerCase()}%`);
    }
    if (typeof category === 'string' && category.trim()) {
      conditions.push('LOWER(category) = ?');
      params.push(category.trim().toLowerCase());
    }
    if (typeof startDate === 'string' && startDate.trim()) {
      conditions.push('event_date >= ?');
      params.push(startDate.trim());
    }
    if (typeof endDate === 'string' && endDate.trim()) {
      conditions.push('event_date <= ?');
      params.push(endDate.trim());
    }
    if (typeof minPrice === 'string' && minPrice.trim() !== '') {
      const parsedMin = Number(minPrice);
      if (!Number.isNaN(parsedMin)) {
        conditions.push('ticket_price >= ?');
        params.push(parsedMin);
      }
    }
    if (typeof maxPrice === 'string' && maxPrice.trim() !== '') {
      const parsedMax = Number(maxPrice);
      if (!Number.isNaN(parsedMax)) {
        conditions.push('ticket_price <= ?');
        params.push(parsedMax);
      }
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `SELECT * FROM events ${whereClause} ORDER BY event_date ASC`;
    const rows = db.prepare(sql).all(...params) as EventRow[];

    return res.status(200).json(rows);
  });

  router.post('/', requireAdmin, (req: Request, res: Response) => {
    const {
      event_code,
      name,
      venue,
      category,
      event_date,
      ticket_price,
      seats_available,
    } = req.body ?? {};

    if (
      !event_code ||
      !name ||
      !venue ||
      !category ||
      !event_date ||
      typeof ticket_price !== 'number' ||
      typeof seats_available !== 'number'
    ) {
      return res.status(400).json({ error: 'All event fields are required and valid' });
    }

    try {
      const info = db
        .prepare(
          `INSERT INTO events
           (event_code, name, venue, category, event_date, ticket_price, seats_available)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          String(event_code).trim(),
          String(name).trim(),
          String(venue).trim(),
          String(category).trim().toLowerCase(),
          String(event_date).trim(),
          ticket_price,
          seats_available
        );

      const created = db
        .prepare('SELECT * FROM events WHERE id = ?')
        .get(Number(info.lastInsertRowid)) as EventRow;

      return res.status(201).json(created);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      if (message.includes('UNIQUE constraint failed')) {
        return res.status(409).json({ error: 'Event code already exists' });
      }
      return res.status(500).json({ error: 'Failed to create event' });
    }
  });

  router.put('/:id', requireAdmin, (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as
      | EventRow
      | undefined;

    if (!existing) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const nextCode =
      req.body?.event_code !== undefined
        ? String(req.body.event_code).trim()
        : existing.event_code;
    const nextName =
      req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const nextVenue =
      req.body?.venue !== undefined ? String(req.body.venue).trim() : existing.venue;
    const nextCategory =
      req.body?.category !== undefined
        ? String(req.body.category).trim().toLowerCase()
        : existing.category;
    const nextDate =
      req.body?.event_date !== undefined
        ? String(req.body.event_date).trim()
        : existing.event_date;
    const nextPrice =
      req.body?.ticket_price !== undefined
        ? Number(req.body.ticket_price)
        : existing.ticket_price;
    const nextSeats =
      req.body?.seats_available !== undefined
        ? Number(req.body.seats_available)
        : existing.seats_available;

    try {
      db.prepare(
        `UPDATE events
         SET event_code = ?, name = ?, venue = ?, category = ?,
             event_date = ?, ticket_price = ?, seats_available = ?
         WHERE id = ?`
      ).run(nextCode, nextName, nextVenue, nextCategory, nextDate, nextPrice, nextSeats, id);

      const updated = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as EventRow;
      return res.status(200).json(updated);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      if (message.includes('UNIQUE constraint failed')) {
        return res.status(409).json({ error: 'Event code already exists' });
      }
      return res.status(500).json({ error: 'Failed to update event' });
    }
  });

  router.delete('/:id', requireAdmin, (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const result = db.prepare('DELETE FROM events WHERE id = ?').run(id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    return res.status(200).json({ deleted: true, id });
  });

  return router;
}