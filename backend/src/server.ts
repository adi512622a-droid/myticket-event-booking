import { createDb } from './db.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 4000);
const DB_PATH = process.env.DB_PATH || 'event_booking.sqlite';

const db = createDb(DB_PATH);
const app = createApp(db);

// Lightweight JSON CORS headers so the React SPA on another port can call the API
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', process.env.CLIENT_ORIGIN || '*');
  res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
});

app.listen(PORT, () => {
  console.log(`Event Ticket Booking API running on http://localhost:${PORT}`);
});