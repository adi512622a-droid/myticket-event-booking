import { useEffect, useState, type FormEvent } from 'react';

interface UserInfo { id: number; email: string; role: 'user' | 'admin'; }
interface EventItem { id: number; event_code: string; name: string; venue: string; category: string; event_date: string; ticket_price: number; seats_available: number; }
interface BookingItem { id: number; event_id: number; event_name?: string; event_code?: string; venue?: string; event_date?: string; tickets: number; total_price: number; status: 'confirmed' | 'cancelled'; booked_at: string; }

const emptyEvent = { event_code: '', name: '', venue: '', category: 'concert', event_date: '', ticket_price: '1200', seats_available: '100' };
const emptyFilters = { name: '', venue: '', category: '', startDate: '', endDate: '', minPrice: '', maxPrice: '' };
const categories = ['', 'concert', 'conference', 'sports', 'theatre'];

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('etb_token'));
  const [user, setUser] = useState<UserInfo | null>(() => {
    try {
      const s = localStorage.getItem('etb_user');
      return s ? (JSON.parse(s) as UserInfo) : null;
    } catch {
      return null;
    }
  });
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'user' | 'admin'>('user');
  const [submitting, setSubmitting] = useState(false);

  const [tab, setTab] = useState<'events' | 'bookings' | 'admin'>('events');
  const [events, setEvents] = useState<EventItem[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [ticketQty, setTicketQty] = useState<Record<number, number>>({});
  const [addSeatsQty, setAddSeatsQty] = useState<Record<number, number>>({});
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyEvent);
  const [filters, setFilters] = useState(emptyFilters);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [activePass, setActivePass] = useState<BookingItem | null>(null);

  const headers = (): Record<string, string> =>
    token ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } : { 'Content-Type': 'application/json' };

  async function safeJson(res: Response) {
    try {
      return await res.json();
    } catch {
      return {};
    }
  }

  async function loadEvents(nextFilters = filters, useSearch = false) {
    if (!token) return;
    try {
      const hasAny = Object.values(nextFilters).some((v) => String(v).trim() !== '');
      const qs = (useSearch || hasAny)
        ? new URLSearchParams(Object.entries(nextFilters).filter(([, v]) => String(v).trim() !== '')).toString()
        : '';
      const res = await fetch(qs ? `/api/events/search?${qs}` : '/api/events', { headers: headers() });
      const data = await safeJson(res);
      if (res.ok && Array.isArray(data)) setEvents(data);
      else setMsg({ ok: false, text: data.error || 'Could not load events from backend.' });
    } catch {
      setMsg({ ok: false, text: 'Backend unreachable on port 4000. Start the backend server first.' });
    }
  }

  async function loadBookings() {
    if (!token) return;
    try {
      const res = await fetch('/api/bookings/me', { headers: headers() });
      const data = await safeJson(res);
      if (res.ok && Array.isArray(data)) setBookings(data);
    } catch {
      // ignore background refresh error
    }
  }

  useEffect(() => {
    if (token) { loadEvents(filters, false); loadBookings(); }
  }, [token]);

  function toggleAuthMode() {
    setMsg(null);
    setAuthMode((prev) => (prev === 'login' ? 'register' : 'login'));
  }

  async function onAuth(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setMsg(null);
    setSubmitting(true);
    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = authMode === 'login' ? { email, password } : { email, password, role };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setMsg({ ok: false, text: data.error || `Request failed (${res.status}).` });
        return;
      }
      if (authMode === 'register') {
        setAuthMode('login');
        setMsg({ ok: true, text: 'Account created! Now click Enter TicketVault to sign in.' });
        return;
      }
      if (data.token && data.user) {
        localStorage.setItem('etb_token', data.token);
        localStorage.setItem('etb_user', JSON.stringify(data.user));
        setToken(data.token);
        setUser(data.user);
      } else {
        setMsg({ ok: false, text: 'Login succeeded but token or user data was missing.' });
      }
    } catch {
      setMsg({ ok: false, text: 'Cannot reach backend API (/api/auth). Make sure backend is running on port 4000.' });
    } finally {
      setSubmitting(false);
    }
  }

  function logout() {
    localStorage.removeItem('etb_token');
    localStorage.removeItem('etb_user');
    setToken(null);
    setUser(null);
    setTab('events');
    setActivePass(null);
    setMsg(null);
  }

  async function bookEvent(id: number) {
    const qty = Math.max(1, Number(ticketQty[id] ?? 1));
    try {
      const res = await fetch(`/api/events/${id}/book`, { method: 'POST', headers: headers(), body: JSON.stringify({ tickets: qty }) });
      const data = await safeJson(res);
      setMsg({ ok: res.ok, text: res.ok ? `Confirmed ${data.tickets} pass(es) • Total ₹${data.total_price}` : (data.error || 'Booking failed') });
      if (res.ok) { await loadEvents(filters, true); await loadBookings(); }
    } catch {
      setMsg({ ok: false, text: 'Network error while booking tickets.' });
    }
  }

  async function cancelBooking(id: number) {
    try {
      const res = await fetch(`/api/bookings/${id}/cancel`, { method: 'POST', headers: headers() });
      const data = await safeJson(res);
      setMsg({ ok: res.ok, text: res.ok ? 'Booking cancelled & seats released.' : (data.error || 'Cancellation failed') });
      if (res.ok) {
        if (activePass?.id === id) setActivePass(null);
        await loadEvents(filters, true);
        await loadBookings();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error cancelling booking.' });
    }
  }

  async function saveEvent(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch(editId ? `/api/events/${editId}` : '/api/events', {
        method: editId ? 'PUT' : 'POST',
        headers: headers(),
        body: JSON.stringify({ ...form, ticket_price: Number(form.ticket_price), seats_available: Number(form.seats_available) }),
      });
      const data = await safeJson(res);
      setMsg({ ok: res.ok, text: res.ok ? (editId ? 'Event updated' : 'New event published') : (data.error || 'Could not save event') });
      if (res.ok) { setEditId(null); setForm(emptyEvent); await loadEvents(emptyFilters, false); }
    } catch {
      setMsg({ ok: false, text: 'Network error saving event.' });
    }
  }

  async function deleteEvent(id: number) {
    try {
      const res = await fetch(`/api/events/${id}`, { method: 'DELETE', headers: headers() });
      const data = await safeJson(res);
      setMsg({ ok: res.ok, text: res.ok ? 'Event removed' : (data.error || 'Could not delete event') });
      if (res.ok) await loadEvents(filters, true);
    } catch {
      setMsg({ ok: false, text: 'Network error deleting event.' });
    }
  }

  async function addSeats(id: number) {
    try {
      const res = await fetch(`/api/events/${id}/add-seats`, { method: 'POST', headers: headers(), body: JSON.stringify({ seats: Number(addSeatsQty[id] ?? 10) }) });
      const data = await safeJson(res);
      setMsg({ ok: res.ok, text: res.ok ? `Seats updated — ${data.seats_available} available` : (data.error || 'Could not add seats') });
      if (res.ok) await loadEvents(filters, true);
    } catch {
      setMsg({ ok: false, text: 'Network error adding seats.' });
    }
  }

  function selectQuickCategory(cat: string) {
    const next = { ...filters, category: cat };
    setFilters(next);
    loadEvents(next, true);
  }

  function getPassCode(b: BookingItem) {
    return `TV-${String(b.id).padStart(4, '0')}-${b.event_id}`;
  }

  function downloadTicketFile(b: BookingItem) {
    const passCode = getPassCode(b);
    const eventTitle = b.event_name || `Event #${b.event_id}`;
    const venueText = b.venue || 'Venue TBA';
    const dateText = b.event_date ? new Date(b.event_date).toLocaleString() : 'Date TBA';
    const holder = user?.email || 'Guest';

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>TicketVault Pass - ${passCode}</title>
<style>
  body { font-family: Arial, sans-serif; background: #f4f5f7; padding: 32px; color: #0f172a; }
  .ticket { max-width: 540px; margin: 0 auto; background: #ffffff; border: 2px solid #0f172a; border-radius: 14px; overflow: hidden; }
  .head { background: #111827; color: #ffffff; padding: 18px 22px; display: flex; justify-content: space-between; align-items: center; }
  .code { font-family: monospace; background: #fff7ed; color: #c2410c; padding: 4px 10px; border-radius: 6px; font-weight: bold; }
  .body { padding: 22px; }
  .title { font-size: 22px; font-weight: 800; margin: 0 0 8px; }
  .meta { color: #475569; font-size: 14px; margin: 4px 0; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 18px; padding-top: 14px; border-top: 1px dashed #cbd5e1; }
  .lbl { font-size: 11px; color: #64748b; text-transform: uppercase; }
  .val { font-size: 14px; font-weight: 700; margin-top: 2px; word-break: break-word; }
  .foot { background: #f8fafc; padding: 12px 22px; font-size: 12px; color: #475569; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="ticket">
    <div class="head">
      <strong>TicketVault Official Pass</strong>
      <span class="code">${passCode}</span>
    </div>
    <div class="body">
      <h1 class="title">${eventTitle}</h1>
      <div class="meta">Venue: ${venueText}</div>
      <div class="meta">Date & Time: ${dateText}</div>
      <div class="grid">
        <div><div class="lbl">Attendee</div><div class="val">${holder}</div></div>
        <div><div class="lbl">Tickets</div><div class="val">${b.tickets}</div></div>
        <div><div class="lbl">Total Paid</div><div class="val">₹${b.total_price}</div></div>
      </div>
    </div>
    <div class="foot">
      <span>Status: ${b.status.toUpperCase()}</span>
      <span>Present pass code at venue entry</span>
    </div>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${passCode}.html`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg({ ok: true, text: `Downloaded ticket pass ${passCode}.html` });
  }

  async function copyPassCode(b: BookingItem) {
    const passCode = getPassCode(b);
    try {
      await navigator.clipboard.writeText(passCode);
      setMsg({ ok: true, text: `Copied pass code ${passCode} to clipboard.` });
    } catch {
      setMsg({ ok: true, text: `Pass code: ${passCode}` });
    }
  }

  const confirmedCount = bookings.filter((b) => b.status === 'confirmed').length;
  const totalSeatsLeft = events.reduce((acc, e) => acc + Math.max(0, e.seats_available), 0);

  if (!token || !user) {
    return (
      <div className="tv-auth-shell">
        <div className="tv-auth-card">
          <div className="tv-pill-badge">OFFICIAL TICKET PASSES</div>
          <h1 className="tv-auth-title">TicketVault</h1>
          <p className="tv-auth-sub">
            {authMode === 'login'
              ? 'Sign in to browse events, book seats, and download passes.'
              : 'Create an account to start booking event tickets.'}
          </p>
          {msg && <div className={`tv-banner ${msg.ok ? 'tv-banner-ok' : 'tv-banner-err'}`}>{msg.text}</div>}
          <form onSubmit={onAuth} className="tv-form-stack">
            <label className="tv-field">
              <span>Email</span>
              <input type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="tv-field">
              <span>Password</span>
              <input type="password" required placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            {authMode === 'register' && (
              <label className="tv-field">
                <span>Account Type</span>
                <select value={role} onChange={(e) => setRole(e.target.value as 'user' | 'admin')}>
                  <option value="user">Attendee (Standard User)</option>
                  <option value="admin">Event Organizer (Admin)</option>
                </select>
              </label>
            )}
            <button type="submit" disabled={submitting} className="tv-btn tv-btn-primary tv-btn-block">
              {submitting ? 'Please wait...' : authMode === 'login' ? 'Enter TicketVault →' : 'Create Account →'}
            </button>
          </form>
          <button type="button" className="tv-link-btn" onClick={toggleAuthMode}>
            {authMode === 'login' ? 'New here? Create an account' : 'Already registered? Sign in'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="tv-app">
      <header className="tv-topbar">
        <div className="tv-container tv-topbar-inner">
          <div className="tv-brand">
            <span className="tv-brand-mark">TV</span>
            <div>
              <div className="tv-brand-name">TicketVault</div>
              <div className="tv-brand-meta">{user.email} · <span>{user.role.toUpperCase()}</span></div>
            </div>
          </div>
          <nav className="tv-nav">
            <button type="button" className={`tv-nav-btn ${tab === 'events' ? 'is-active' : ''}`} onClick={() => { setTab('events'); loadEvents(filters, true); }}>
              Events
            </button>
            <button type="button" className={`tv-nav-btn ${tab === 'bookings' ? 'is-active' : ''}`} onClick={() => { setTab('bookings'); loadBookings(); }}>
              My Bookings <span className="tv-count-pill">{confirmedCount}</span>
            </button>
            {user.role === 'admin' && (
              <button type="button" className={`tv-nav-btn ${tab === 'admin' ? 'is-active' : ''}`} onClick={() => setTab('admin')}>
                Admin Panel
              </button>
            )}
            <button type="button" className="tv-btn tv-btn-ghost" onClick={logout}>Sign Out</button>
          </nav>
        </div>
      </header>

      <section className="tv-hero">
        <div className="tv-container tv-hero-inner">
          <div>
            <span className="tv-hero-tag">EVENT TICKET BOOKING SYSTEM</span>
            <h1 className="tv-hero-title">Discover & Book Upcoming Events</h1>
            <p className="tv-hero-desc">Search by venue or category, check live seat availability, and download your ticket pass.</p>
          </div>
          <div className="tv-stats-row">
            <div className="tv-stat-box">
              <div className="tv-stat-num">{events.length}</div>
              <div className="tv-stat-lbl">Events</div>
            </div>
            <div className="tv-stat-box">
              <div className="tv-stat-num">{totalSeatsLeft}</div>
              <div className="tv-stat-lbl">Seats Left</div>
            </div>
            <div className="tv-stat-box">
              <div className="tv-stat-num">{confirmedCount}</div>
              <div className="tv-stat-lbl">Active Passes</div>
            </div>
          </div>
        </div>
      </section>

      <main className="tv-container tv-main">
        {msg && <div className={`tv-banner ${msg.ok ? 'tv-banner-ok' : 'tv-banner-err'}`}>{msg.text}</div>}

        {tab === 'events' && (
          <>
            <div className="tv-cat-bar">
              {categories.map((cat) => (
                <button
                  key={cat || 'all'}
                  type="button"
                  className={`tv-chip ${filters.category === cat ? 'is-selected' : ''}`}
                  onClick={() => selectQuickCategory(cat)}
                >
                  {cat ? cat.charAt(0).toUpperCase() + cat.slice(1) : 'All Events'}
                </button>
              ))}
            </div>

            <div className="tv-filter-panel">
              <input placeholder="Event name..." value={filters.name} onChange={(e) => setFilters({ ...filters, name: e.target.value })} />
              <input placeholder="Venue..." value={filters.venue} onChange={(e) => setFilters({ ...filters, venue: e.target.value })} />
              <input type="number" placeholder="Min price (₹)" value={filters.minPrice} onChange={(e) => setFilters({ ...filters, minPrice: e.target.value })} />
              <input type="number" placeholder="Max price (₹)" value={filters.maxPrice} onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })} />
              <input type="datetime-local" value={filters.startDate} onChange={(e) => setFilters({ ...filters, startDate: e.target.value })} />
              <input type="datetime-local" value={filters.endDate} onChange={(e) => setFilters({ ...filters, endDate: e.target.value })} />
              <div className="tv-filter-actions">
                <button type="button" className="tv-btn tv-btn-primary" onClick={() => loadEvents(filters, true)}>Search / Filter</button>
                <button type="button" className="tv-btn tv-btn-secondary" onClick={() => { setFilters(emptyFilters); loadEvents(emptyFilters, false); }}>Reset</button>
              </div>
            </div>

            {events.length === 0 ? (
              <div className="tv-empty">No upcoming events found. Reset filters or add an event from the Admin Panel.</div>
            ) : (
              <div className="tv-grid">
                {events.map((ev) => {
                  const past = new Date(ev.event_date).getTime() <= Date.now();
                  const soldOut = ev.seats_available <= 0;
                  const disabled = past || soldOut;
                  const qty = Math.max(1, Number(ticketQty[ev.id] ?? 1));
                  const subtotal = qty * ev.ticket_price;

                  return (
                    <article key={ev.id} className="tv-event-card">
                      <div className="tv-card-top">
                        <span className="tv-badge-cat">{ev.category}</span>
                        <span className={`tv-badge-stock ${soldOut ? 'is-out' : 'is-ok'}`}>
                          {soldOut ? 'Sold Out' : `${ev.seats_available} seats available`}
                        </span>
                      </div>

                      <h3 className="tv-event-title">{ev.name}</h3>
                      <div className="tv-event-meta">Venue: {ev.venue}</div>
                      <div className="tv-event-meta">Date: {new Date(ev.event_date).toLocaleString()}</div>
                      <div className="tv-event-code">Code: {ev.event_code}</div>

                      <div className="tv-price-row">
                        <div>
                          <div className="tv-price-lbl">Ticket Price</div>
                          <div className="tv-price-val">₹{ev.ticket_price}</div>
                        </div>
                        <div className="tv-right">
                          <div className="tv-price-lbl">Total ({qty})</div>
                          <div className="tv-subtotal-val">₹{subtotal}</div>
                        </div>
                      </div>

                      <div className="tv-book-row">
                        <input
                          type="number"
                          min={1}
                          max={Math.max(1, ev.seats_available)}
                          disabled={disabled}
                          value={qty}
                          onChange={(e) => setTicketQty({ ...ticketQty, [ev.id]: Number(e.target.value) })}
                        />
                        <button type="button" disabled={disabled} className="tv-btn tv-btn-primary tv-flex-grow" onClick={() => bookEvent(ev.id)}>
                          {past ? 'Event Started' : soldOut ? 'Sold Out' : 'Book Tickets'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'bookings' && (
          <div className="tv-stack">
            <h2 className="tv-section-heading">My Bookings & Ticket Passes</h2>
            {bookings.length === 0 ? (
              <div className="tv-empty">You have no bookings yet.</div>
            ) : (
              bookings.map((b) => {
                const canCancel = b.status === 'confirmed' && (!b.event_date || new Date(b.event_date).getTime() > Date.now());
                const passCode = getPassCode(b);
                return (
                  <div key={b.id} className="tv-pass-card">
                    <div>
                      <div className="tv-pass-head">
                        <span className="tv-pass-title">{b.event_name || `Event #${b.event_id}`}</span>
                        <span className={`tv-status-pill ${b.status === 'confirmed' ? 'is-confirmed' : 'is-cancelled'}`}>{b.status}</span>
                        <span className="tv-pass-ref">{passCode}</span>
                      </div>
                      <div className="tv-pass-sub">
                        {b.tickets} ticket(s) · Total <strong>₹{b.total_price}</strong>{b.venue ? ` · ${b.venue}` : ''}
                      </div>
                    </div>
                    <div className="tv-row-gap">
                      {b.status === 'confirmed' && (
                        <>
                          <button type="button" className="tv-btn tv-btn-secondary" onClick={() => setActivePass(b)}>
                            View Pass
                          </button>
                          <button type="button" className="tv-btn tv-btn-primary" onClick={() => downloadTicketFile(b)}>
                            Download Ticket
                          </button>
                        </>
                      )}
                      {canCancel && (
                        <button type="button" className="tv-btn tv-btn-danger" onClick={() => cancelBooking(b.id)}>Cancel</button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'admin' && user.role === 'admin' && (
          <div className="tv-admin-grid">
            <form onSubmit={saveEvent} className="tv-panel tv-form-stack">
              <h2 className="tv-section-heading">{editId ? `Edit Event #${editId}` : 'Create Event'}</h2>
              <input required placeholder="Event Code (e.g. EVT-101)" value={form.event_code} onChange={(e) => setForm({ ...form, event_code: e.target.value })} />
              <input required placeholder="Event Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <input required placeholder="Venue" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} />
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="concert">Concert</option>
                <option value="conference">Conference</option>
                <option value="sports">Sports</option>
                <option value="theatre">Theatre</option>
              </select>
              <input type="datetime-local" required value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} />
              <div className="tv-two-col">
                <input type="number" required placeholder="Price (₹)" value={form.ticket_price} onChange={(e) => setForm({ ...form, ticket_price: e.target.value })} />
                <input type="number" required placeholder="Seats" value={form.seats_available} onChange={(e) => setForm({ ...form, seats_available: e.target.value })} />
              </div>
              <div className="tv-row-gap">
                <button type="submit" className="tv-btn tv-btn-primary">{editId ? 'Update Event' : 'Create Event'}</button>
                {editId && (
                  <button type="button" className="tv-btn tv-btn-secondary" onClick={() => { setEditId(null); setForm(emptyEvent); }}>Cancel</button>
                )}
              </div>
            </form>

            <div className="tv-stack">
              <h2 className="tv-section-heading">Manage Events & Seats</h2>
              {events.map((ev) => (
                <div key={ev.id} className="tv-panel tv-admin-item">
                  <div className="tv-admin-item-top">
                    <div>
                      <div className="tv-pass-title">{ev.name}</div>
                      <div className="tv-pass-sub">{ev.event_code} · {ev.venue} · <strong>{ev.seats_available} seats</strong> · ₹{ev.ticket_price}</div>
                    </div>
                    <div className="tv-row-gap">
                      <button type="button" className="tv-btn tv-btn-secondary" onClick={() => { setEditId(ev.id); setForm({ event_code: ev.event_code, name: ev.name, venue: ev.venue, category: ev.category, event_date: ev.event_date.slice(0, 16), ticket_price: String(ev.ticket_price), seats_available: String(ev.seats_available) }); }}>Edit</button>
                      <button type="button" className="tv-btn tv-btn-danger" onClick={() => deleteEvent(ev.id)}>Delete</button>
                    </div>
                  </div>
                  <div className="tv-row-gap">
                    <input type="number" min={1} value={addSeatsQty[ev.id] ?? 10} onChange={(e) => setAddSeatsQty({ ...addSeatsQty, [ev.id]: Number(e.target.value) })} />
                    <button type="button" className="tv-btn tv-btn-success" onClick={() => addSeats(ev.id)}>Add Seats</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {activePass && (
        <div className="tv-modal-backdrop" onClick={() => setActivePass(null)}>
          <div className="tv-ticket-stub" onClick={(e) => e.stopPropagation()}>
            <div className="tv-stub-top">
              <span className="tv-pill-badge">CONFIRMED TICKET PASS</span>
              <span className="tv-pass-ref">{getPassCode(activePass)}</span>
            </div>
            <h3 className="tv-stub-title">{activePass.event_name || `Event #${activePass.event_id}`}</h3>
            <div className="tv-stub-meta">Venue: {activePass.venue || 'Venue TBA'}</div>
            {activePass.event_date && (
              <div className="tv-stub-meta">Date: {new Date(activePass.event_date).toLocaleString()}</div>
            )}
            <div className="tv-stub-grid">
              <div>
                <div className="tv-price-lbl">Attendee</div>
                <div className="tv-stub-val">{user.email}</div>
              </div>
              <div>
                <div className="tv-price-lbl">Tickets</div>
                <div className="tv-stub-val">{activePass.tickets}</div>
              </div>
              <div>
                <div className="tv-price-lbl">Total Paid</div>
                <div className="tv-stub-val">₹{activePass.total_price}</div>
              </div>
            </div>
            <div className="tv-row-gap tv-stub-actions">
              <button type="button" className="tv-btn tv-btn-primary tv-flex-grow" onClick={() => downloadTicketFile(activePass)}>
                Download Ticket
              </button>
              <button type="button" className="tv-btn tv-btn-secondary" onClick={() => copyPassCode(activePass)}>
                Copy Code
              </button>
              <button type="button" className="tv-btn tv-btn-secondary" onClick={() => setActivePass(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default App;