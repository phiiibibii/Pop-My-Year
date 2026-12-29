import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fireworks } from './public/fireworks.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.join(root, 'public');
const newYear = Date.UTC(2027, 0, 1);
const allowedEffects = new Set(fireworks.map(effect => effect.id));
const maxLetters = 250;
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2'
};

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Please send a JSON request.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 8192) {
      request.resume();
      throw new RequestError(413, 'That request is too large.');
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new RequestError(400, 'Please send valid letter details.');
  }
}

function requiredText(value, maxLength, message) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed || trimmed.length > maxLength) throw new RequestError(400, message);
  return trimmed;
}

function midnightIn(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.length > 100) {
    throw new RequestError(400, 'Choose a valid time zone.');
  }
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' });
  } catch {
    throw new RequestError(400, 'Choose a valid time zone.');
  }
  function offsetAt(time) {
    const zone = formatter.formatToParts(time).find(part => part.type === 'timeZoneName').value;
    const offset = /^GMT([+-])(\d{2}):(\d{2})$/.exec(zone);
    return offset ? (offset[1] === '-' ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) * 60000 : 0;
  }
  const approximate = newYear - offsetAt(newYear);
  return newYear - offsetAt(approximate);
}

function tokenDigest(token) {
  return createHash('sha256').update(token).digest();
}

function authorize(inbox, request) {
  const token = /^Bearer ([\w-]{43})$/.exec(request.headers.authorization ?? '')?.[1];
  if (!token || !timingSafeEqual(tokenDigest(token), Buffer.from(inbox.ownerHash, 'hex'))) {
    throw new RequestError(403, 'Open My Letters with your private inbox link.');
  }
}

function invitation(inbox) {
  return { id: inbox.id, name: inbox.name, timeZone: inbox.timeZone, opensAt: inbox.opensAt };
}

function openedLetter(letter) {
  return { id: letter.id, sender: letter.sender, firework: letter.firework, message: letter.message };
}

export function createApp({ dataDir = path.resolve(process.env.DATA_DIR ?? path.join(root, 'data')), now = Date.now } = {}) {
  mkdirSync(dataDir, { recursive: true });

  function recordPath(id) { return path.join(dataDir, `${id}.json`); }

  function readInbox(id) {
    const file = recordPath(id);
    if (!existsSync(file)) throw new RequestError(404, 'This Pop My Year link could not be found.');
    return JSON.parse(readFileSync(file, 'utf8'));
  }

  function saveInbox(inbox) {
    const target = recordPath(inbox.id);
    const temporary = `${target}.tmp`;
    writeFileSync(temporary, JSON.stringify(inbox), { mode: 0o600 });
    renameSync(temporary, target);
  }

  async function handleApi(request, response, pathname) {
    if (pathname === '/api/inboxes' && request.method === 'POST') {
      const body = await readJson(request);
      const name = requiredText(body.name, 50, 'Enter a name of up to 50 characters.');
      const opensAt = midnightIn(body.timeZone);
      const ownerToken = randomBytes(32).toString('base64url');
      let id;
      do { id = randomBytes(9).toString('base64url'); } while (existsSync(recordPath(id)));
      const inbox = { id, name, timeZone: body.timeZone, opensAt, ownerHash: tokenDigest(ownerToken).toString('hex'), letters: [] };
      saveInbox(inbox);
      return sendJson(response, 201, { ...invitation(inbox), ownerToken });
    }

    const match = /^\/api\/inboxes\/([\w-]{12})(?:\/(mine|letters)(?:\/([\w-]{16})\/open)?)?$/.exec(pathname);
    if (!match) throw new RequestError(404, 'This page could not be found.');
    const [, id, action, letterId] = match;

    if (!action && request.method === 'GET') return sendJson(response, 200, invitation(readInbox(id)));

    if (action === 'mine' && !letterId && request.method === 'GET') {
      const inbox = readInbox(id);
      authorize(inbox, request);
      const serverNow = now();
      const locked = serverNow < inbox.opensAt;
      return sendJson(response, 200, {
        ...invitation(inbox), locked, serverNow, count: inbox.letters.length,
        letters: locked ? [] : inbox.letters.map(letter => letter.openedAt != null
          ? { ...openedLetter(letter), opened: true }
          : { id: letter.id, opened: false })
      });
    }

    if (action === 'letters' && !letterId && request.method === 'POST') {
      const body = await readJson(request);
      const message = requiredText(body.message, 2000, 'Write a letter of up to 2,000 characters.');
      const sender = body.sender == null ? null : requiredText(body.sender, 50, 'Enter a name of up to 50 characters.');
      if (!allowedEffects.has(body.firework)) throw new RequestError(400, 'Choose one of the six fireworks.');
      if (typeof body.receipt !== 'string' || !/^[\w-]{16,64}$/.test(body.receipt)) {
        throw new RequestError(400, 'Refresh the page and try sending your letter again.');
      }
      const inbox = readInbox(id);
      const existing = inbox.letters.find(entry => entry.receipt === body.receipt);
      if (existing) return sendJson(response, 200, { id: existing.id });
      if (inbox.letters.length >= maxLetters) throw new RequestError(409, 'This inbox has reached its letter limit.');
      const letter = { id: randomBytes(12).toString('base64url'), receipt: body.receipt, message, sender, firework: body.firework };
      inbox.letters.push(letter);
      saveInbox(inbox);
      return sendJson(response, 201, { id: letter.id });
    }

    if (action === 'letters' && letterId && request.method === 'POST') {
      const inbox = readInbox(id);
      authorize(inbox, request);
      const serverNow = now();
      if (serverNow < inbox.opensAt) throw new RequestError(423, 'Your letters are locked until midnight.');
      const letter = inbox.letters.find(entry => entry.id === letterId);
      if (!letter) throw new RequestError(404, 'This letter could not be found.');
      if (letter.openedAt == null) {
        letter.openedAt = serverNow;
        saveInbox(inbox);
      }
      return sendJson(response, 200, { ...openedLetter(letter), opened: true });
    }

    throw new RequestError(405, 'That action is not available.');
  }

  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' blob:; media-src 'self' blob:; style-src 'self'; form-action 'self'");
    try {
      const { pathname } = new URL(request.url, 'http://localhost');
      if (pathname.startsWith('/api/')) return await handleApi(request, response, pathname);
      if (request.method !== 'GET' && request.method !== 'HEAD') throw new RequestError(405, 'That action is not available.');
      const file = pathname === '/' ? '/index.html' : pathname;
      const contentType = contentTypes[path.extname(file)];
      const resolved = path.join(publicRoot, file);
      if (!contentType || !resolved.startsWith(`${publicRoot}${path.sep}`) || !existsSync(resolved) || !statSync(resolved).isFile()) {
        throw new RequestError(404, 'This page could not be found.');
      }
      response.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': file.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache' });
      if (request.method === 'HEAD') return response.end();
      createReadStream(resolved).on('error', error => response.destroy(error)).pipe(response);
    } catch (error) {
      if (!(error instanceof RequestError)) console.error(error);
      sendJson(response, error.status ?? 500, { error: error.status ? error.message : 'Something went wrong. Please try again.' });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? '0.0.0.0';
  createApp().listen(port, host, () => console.log(`Pop My Year is running at http://localhost:${port}`));
}
