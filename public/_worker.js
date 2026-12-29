import { fireworks } from './fireworks.js';

const newYear = Date.UTC(2027, 0, 1);
const effects = new Set(fireworks.map(({ id }) => id));
const baseHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' blob:; media-src 'self' blob:; style-src 'self'; form-action 'self'"
};

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200) {
  return Response.json(data, { status, headers: { ...baseHeaders, 'Cache-Control': 'no-store' } });
}

async function details(request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Please send a JSON request.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, 'Please send valid letter details.');
  const chunks = [];
  let size = 0;
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 8192) {
        await reader.cancel();
        throw new RequestError(413, 'That request is too large.');
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    const data = JSON.parse(chunks.join(''));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, 'Please send valid letter details.');
  } finally {
    reader.releaseLock();
  }
}

function requiredText(value, maximum, message) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > maximum) throw new RequestError(400, message);
  return text;
}

function midnightIn(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.length > 100) throw new RequestError(400, 'Choose a valid time zone.');
  let formatter;
  try { formatter = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' }); }
  catch { throw new RequestError(400, 'Choose a valid time zone.'); }

  function offsetAt(timestamp) {
    const zone = formatter.formatToParts(timestamp).find(part => part.type === 'timeZoneName').value;
    const offset = /^GMT([+-])(\d{2}):(\d{2})$/.exec(zone);
    return offset ? (offset[1] === '-' ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) * 60000 : 0;
  }

  return newYear - offsetAt(newYear - offsetAt(newYear));
}

function token(length) {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(length))))
    .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function digest(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function authorize(inbox, request) {
  const key = /^Bearer ([\w-]{43})$/.exec(request.headers.get('authorization') || '')?.[1];
  if (!key) throw new RequestError(403, 'Open My Letters with your private inbox link.');
  const hash = await digest(key);
  let mismatch = 0;
  for (let i = 0; i < hash.length; i++) mismatch |= hash.charCodeAt(i) ^ inbox.owner_hash.charCodeAt(i);
  if (mismatch) throw new RequestError(403, 'Open My Letters with your private inbox link.');
}

async function findInbox(db, id) {
  const inbox = await db.prepare('SELECT id, name, time_zone, opens_at, owner_hash FROM inboxes WHERE id = ?').bind(id).first();
  if (!inbox) throw new RequestError(404, 'This Pop My Year link could not be found.');
  return inbox;
}

function invitation(inbox) {
  return { id: inbox.id, name: inbox.name, timeZone: inbox.time_zone, opensAt: inbox.opens_at };
}

function openedLetter(letter) {
  return { id: letter.id, sender: letter.sender, firework: letter.firework, message: letter.message, opened: true };
}

async function createInbox(db, request) {
  const body = await details(request);
  const name = requiredText(body.name, 50, 'Enter a name of up to 50 characters.');
  const opensAt = midnightIn(body.timeZone);
  const ownerToken = token(32);
  const ownerHash = await digest(ownerToken);
  const inbox = await db.prepare('INSERT INTO inboxes (id, name, time_zone, opens_at, owner_hash) VALUES (?, ?, ?, ?, ?) RETURNING id, name, time_zone, opens_at')
    .bind(token(9), name, body.timeZone, opensAt, ownerHash).first();
  return json({ ...invitation(inbox), ownerToken }, 201);
}

async function myInbox(db, request, inbox, now) {
  await authorize(inbox, request);
  const locked = now < inbox.opens_at;
  if (locked) {
    const result = await db.prepare('SELECT COUNT(*) AS count FROM letters WHERE inbox_id = ?').bind(inbox.id).first();
    return json({ ...invitation(inbox), count: result.count, letters: [], locked, serverNow: now });
  }
  const { results } = await db.prepare('SELECT id, sender, firework, message, opened_at FROM letters WHERE inbox_id = ? ORDER BY created_at, id').bind(inbox.id).all();
  const letters = results.map(letter => letter.opened_at == null ? { id: letter.id, opened: false } : openedLetter(letter));
  return json({ ...invitation(inbox), count: letters.length, letters, locked, serverNow: now });
}

async function sendLetter(db, request, inbox, now) {
  const body = await details(request);
  const message = requiredText(body.message, 2000, 'Write a letter of up to 2,000 characters.');
  const sender = body.sender == null ? null : requiredText(body.sender, 50, 'Enter a name of up to 50 characters.');
  if (!effects.has(body.firework)) throw new RequestError(400, 'Choose one of the six fireworks.');
  if (typeof body.receipt !== 'string' || !/^[\w-]{16,64}$/.test(body.receipt)) {
    throw new RequestError(400, 'Refresh the page and try sending your letter again.');
  }
  const inserted = await db.prepare(`INSERT INTO letters (id, inbox_id, receipt, message, sender, firework, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM letters WHERE inbox_id = ?) < 250
    ON CONFLICT(inbox_id, receipt) DO NOTHING RETURNING id`)
    .bind(token(12), inbox.id, body.receipt, message, sender, body.firework, now, inbox.id).first();
  if (inserted) return json({ id: inserted.id }, 201);
  const existing = await db.prepare('SELECT id FROM letters WHERE inbox_id = ? AND receipt = ?').bind(inbox.id, body.receipt).first();
  if (existing) return json({ id: existing.id });
  throw new RequestError(409, 'This inbox has reached its letter limit.');
}

async function openLetter(db, request, inbox, id, now) {
  await authorize(inbox, request);
  if (now < inbox.opens_at) throw new RequestError(423, 'Your letters are locked until midnight.');
  const letter = await db.prepare('UPDATE letters SET opened_at = COALESCE(opened_at, ?) WHERE inbox_id = ? AND id = ? RETURNING id, sender, firework, message')
    .bind(now, inbox.id, id).first();
  if (!letter) throw new RequestError(404, 'This letter could not be found.');
  return json(openedLetter(letter));
}

async function api(request, pathname, db, now) {
  if (pathname === '/api/inboxes' && request.method === 'POST') return createInbox(db, request);
  const match = /^\/api\/inboxes\/([\w-]{12})(?:\/(mine|letters)(?:\/([\w-]{16})\/open)?)?$/.exec(pathname);
  if (!match) throw new RequestError(404, 'This page could not be found.');
  const [, id, action, letterId] = match;
  const inbox = await findInbox(db, id);
  if (!action && request.method === 'GET') return json(invitation(inbox));
  if (action === 'mine' && !letterId && request.method === 'GET') return myInbox(db, request, inbox, now);
  if (action === 'letters' && request.method === 'POST') {
    return letterId ? openLetter(db, request, inbox, letterId, now) : sendLetter(db, request, inbox, now);
  }
  throw new RequestError(405, 'That action is not available.');
}

export function handler(clock = Date.now) {
  return {
    async fetch(request, env) {
      try {
        const { pathname } = new URL(request.url);
        if (pathname.startsWith('/api/')) return await api(request, pathname, env.DB, clock());
        if (request.method !== 'GET' && request.method !== 'HEAD') throw new RequestError(405, 'That action is not available.');
        const asset = await env.ASSETS.fetch(request);
        const response = new Response(asset.body, asset);
        for (const [name, value] of Object.entries(baseHeaders)) response.headers.set(name, value);
        return response;
      } catch (error) {
        if (!(error instanceof RequestError)) console.error(error);
        return json({ error: error.status ? error.message : 'Something went wrong. Please try again.' }, error.status ?? 500);
      }
    }
  };
}

export default handler();
