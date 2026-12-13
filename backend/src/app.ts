import express, { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import Database from 'better-sqlite3';
import { createDb } from './db.js';
import { createEventsRouter } from './routes/events.js';
import { createBookingsRouter } from './routes/bookings.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

export function createApp(db: Database.Database = createDb(':memory:')) {
  const app = express();

  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', process.env.CLIENT_ORIGIN || '*');
    res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    return next();
  });

  app.use(express.json());

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const { email, password, role } = req.body ?? {};

    if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Valid email and password are required' });
    }

    const safeRole = role === 'admin' ? 'admin' : 'user';
    const passwordHash = bcrypt.hashSync(password, 10);

    try {
      const stmt = db.prepare(
        'INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)'
      );
      const info = stmt.run(email.trim().toLowerCase(), passwordHash, safeRole);

      return res.status(201).json({
        id: Number(info.lastInsertRowid),
        email: email.trim().toLowerCase(),
        role: safeRole,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      if (message.includes('UNIQUE constraint failed')) {
        return res.status(409).json({ error: 'Email already registered' });
      }
      return res.status(500).json({ error: 'Failed to register user' });
    }
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};

    if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = db
      .prepare('SELECT id, email, password_hash, role FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as
      | { id: number; email: string; password_hash: string; role: string }
      | undefined;

    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = jwt.sign(
      { sub: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    return res.status(200).json({
      token,
      user: { id: user.id, email: user.email, role: user.role },
    });
  });

  app.use('/api/events', createEventsRouter(db));
  app.use('/api', createBookingsRouter(db));

  return app;
}