/*
 * PuChecker client: verdicts, telemetry and training labels.
 * Every call is fail-safe: if PuChecker is down the site works as before.
 */
import { appendFile, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  PUCHECKER_URL, PUCHECKER_KEY, PUCHECKER_ADMIN_KEY, PUCHECKER_VOTE,
  PUCHECKER_LABELS_FILE,
} from '../../core/config.js';
import {
  buildPuCheckerVote, deriveTeacherLabel, csvRow, CSV_HEADER,
} from './puCheckerRules.js';

const TIMEOUT_MS = 3000;
const FLUSH_MS = 30 * 1000;
const OBSERVE_EVERY_MS = 60 * 1000;
const MAX_QUEUE = 5000;
const MAX_REMEMBERED = 50000;

async function request(path, key, body) {
  const response = await fetch(`${PUCHECKER_URL.replace(/\/+$/, '')}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'X-API-Key': key,
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

/* @return provider vote or null if PuChecker is not configured */
export async function checkPuChecker(ip) {
  if (!PUCHECKER_URL || !PUCHECKER_KEY) {
    return null;
  }
  try {
    const result = await request(
      `/check?ip=${encodeURIComponent(ip)}`, PUCHECKER_KEY,
    );
    return buildPuCheckerVote(result, PUCHECKER_VOTE);
  } catch (error) {
    console.warn(`PuChecker lookup failed: ${error.message}`);
    return {
      name: 'PuChecker', status: 'unavailable', flagged: false, detail: 'error',
    };
  }
}

/* telemetry: batched, at most one event per ip+session per minute */
let events = [];
const lastSeen = new Map();

export function observeVisit(ip, session, fp) {
  if (!PUCHECKER_URL || !PUCHECKER_ADMIN_KEY || events.length >= MAX_QUEUE) {
    return;
  }
  const now = Date.now();
  const id = `${ip}|${session}`;
  if (now - (lastSeen.get(id) || 0) < OBSERVE_EVERY_MS) {
    return;
  }
  if (lastSeen.size >= MAX_REMEMBERED) {
    lastSeen.clear();
  }
  lastSeen.set(id, now);
  events.push({
    ip, session, fp, ts: new Date(now).toISOString(),
  });
}

setInterval(async () => {
  if (!events.length) return;
  const batch = events;
  events = [];
  try {
    await request('/v1/observe', PUCHECKER_ADMIN_KEY, { events: batch });
  } catch (error) {
    console.warn(`PuChecker telemetry failed: ${error.message}`);
  }
}, FLUSH_MS).unref();

/* labels */
let written = null;

function loadWritten(file) {
  try {
    return new Set(readFileSync(file, 'utf8').split('\n')
      .map((line) => line.split(',').slice(0, 2).join(',')));
  } catch {
    return new Set();
  }
}

function saveLabel(ip, label, source) {
  if (!PUCHECKER_LABELS_FILE) return;
  const file = resolve(PUCHECKER_LABELS_FILE);
  if (!written) written = loadWritten(file);
  const id = `${ip},${label}`;
  if (written.has(id)) return;
  const prefix = written.size ? '' : CSV_HEADER;
  written.add(id);
  appendFile(file, prefix + csvRow(ip, label, source), (error) => {
    if (error) console.warn(`PuChecker label write failed: ${error.message}`);
  });
}

/*
 * Weak label from agreement of other providers. Only goes to the CSV for
 * training, never to /v1/feedback (which would force the verdict for 45 days).
 * PuChecker's own vote must not be passed in here.
 */
export function recordTeacherLabel(ip, votes) {
  const label = deriveTeacherLabel(votes);
  if (label) saveLabel(ip, label, 'weak-site-consensus');
}

/* a human decision: applied immediately and used for training */
export async function recordAdminLabel(ip, label) {
  saveLabel(ip, label, 'site-admin');
  if (!PUCHECKER_URL || !PUCHECKER_ADMIN_KEY) return;
  try {
    await request('/v1/feedback', PUCHECKER_ADMIN_KEY, {
      labels: [{
        ip, class: label, source: 'site-admin', verified: true,
      }],
    });
  } catch (error) {
    console.warn(`PuChecker feedback failed: ${error.message}`);
  }
}
