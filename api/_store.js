import fs from 'fs';
import path from 'path';
import { createClient } from 'redis';
import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  DEFAULT_COLOR_INDEX,
  PALETTE
} from '../shared/constants.js';

const ROOT_DIR = process.cwd();
const DATA_FILE = path.join(ROOT_DIR, 'canvas-data.json');
const TEMP_DATA_FILE = path.join(ROOT_DIR, 'canvas-data.tmp.json');
const REDIS_KEY = 'lplace:canvas';
const REDIS_TCP_URL = process.env.REDIS_URL || '';
const REDIS_REST_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const REDIS_REST_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const HAS_REDIS_TCP = Boolean(REDIS_TCP_URL);
const HAS_REDIS_REST = Boolean(REDIS_REST_URL && REDIS_REST_TOKEN);
const HAS_REDIS = HAS_REDIS_TCP || HAS_REDIS_REST;
const IS_VERCEL = Boolean(process.env.VERCEL);

const rawCooldownMs = process.env.COOLDOWN_MS !== undefined ? Number(process.env.COOLDOWN_MS) : NaN;
const rawCooldownSeconds = process.env.COOLDOWN_SECONDS !== undefined ? Number(process.env.COOLDOWN_SECONDS) : NaN;
export const COOLDOWN_MS = Number.isFinite(rawCooldownMs)
  ? Math.max(0, rawCooldownMs)
  : Number.isFinite(rawCooldownSeconds)
    ? Math.max(0, rawCooldownSeconds * 1000)
    : 150;

const TOTAL_PIXELS = CANVAS_WIDTH * CANVAS_HEIGHT;
const CLIENT_TTL_MS = 15000;
const SAVE_INTERVAL_MS = 10000;

const pixels = new Uint8Array(TOTAL_PIXELS);
pixels.fill(DEFAULT_COLOR_INDEX);

let version = 1;
let isDirty = false;
let initialized = false;
let redisClient = null;
let redisConnectPromise = null;
const cooldownByIp = new Map();
const activeClients = new Map();

function applyCanvasData(parsed) {
  if (
    !parsed ||
    parsed.width !== CANVAS_WIDTH ||
    parsed.height !== CANVAS_HEIGHT ||
    !Array.isArray(parsed.pixels) ||
    parsed.pixels.length !== TOTAL_PIXELS
  ) {
    return false;
  }
  for (let i = 0; i < TOTAL_PIXELS; i += 1) {
    const value = parsed.pixels[i];
    if (Number.isInteger(value) && value >= 0 && value < PALETTE.length) {
      pixels[i] = value;
    } else {
      pixels[i] = DEFAULT_COLOR_INDEX;
    }
  }
  if (Number.isInteger(parsed.version) && parsed.version > version) {
    version = parsed.version;
  }
  return true;
}

async function getRedisClient() {
  if (redisClient && redisClient.isOpen) {
    return redisClient;
  }
  if (!redisConnectPromise) {
    const client = createClient({ url: REDIS_TCP_URL });
    client.on('error', (err) => {
      console.error('Redis client error:', err.message);
    });
    redisConnectPromise = client
      .connect()
      .then(() => {
        redisClient = client;
        return client;
      })
      .finally(() => {
        redisConnectPromise = null;
      });
  }
  return redisConnectPromise;
}

async function redisRestCommand(commandArgs) {
  const res = await fetch(REDIS_REST_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${REDIS_REST_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(commandArgs)
  });
  if (!res.ok) {
    throw new Error(`Redis HTTP ${res.status}`);
  }
  return res.json();
}

async function loadFromRedis() {
  try {
    let raw = null;
    if (HAS_REDIS_TCP) {
      const client = await getRedisClient();
      raw = await client.get(REDIS_KEY);
    } else if (HAS_REDIS_REST) {
      const data = await redisRestCommand(['GET', REDIS_KEY]);
      raw = data && typeof data.result === 'string' ? data.result : null;
    }
    if (typeof raw === 'string' && raw.length > 0) {
      const parsed = JSON.parse(raw);
      applyCanvasData(parsed);
    }
  } catch (err) {
    console.error('Failed to load canvas from Redis:', err.message);
  }
}

async function saveToRedis() {
  try {
    const payload = JSON.stringify({
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      pixels: Array.from(pixels),
      version
    });
    if (HAS_REDIS_TCP) {
      const client = await getRedisClient();
      await client.set(REDIS_KEY, payload);
    } else if (HAS_REDIS_REST) {
      await redisRestCommand(['SET', REDIS_KEY, payload]);
    }
    isDirty = false;
  } catch (err) {
    console.error('Failed to save canvas to Redis:', err.message);
  }
}

function loadFromDisk() {
  if (IS_VERCEL || !fs.existsSync(DATA_FILE)) {
    return;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (applyCanvasData(parsed)) {
      console.log(`Canvas data loaded: ${DATA_FILE}`);
    } else {
      console.warn('Saved canvas dimensions mismatch, created a new canvas.');
    }
  } catch (err) {
    console.error('Failed to load canvas data:', err.message);
  }
}

export function saveCanvasToDisk(force = false) {
  if (IS_VERCEL || (!isDirty && !force)) {
    return;
  }
  try {
    const payload = JSON.stringify({
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      pixels: Array.from(pixels),
      version
    });
    fs.writeFileSync(TEMP_DATA_FILE, payload, 'utf8');
    fs.renameSync(TEMP_DATA_FILE, DATA_FILE);
    isDirty = false;
  } catch (err) {
    console.error('Failed to save canvas data:', err.message);
  }
}

async function ensureInitialized() {
  if (initialized) {
    if (HAS_REDIS) {
      await loadFromRedis();
    }
    return;
  }
  initialized = true;
  if (HAS_REDIS) {
    await loadFromRedis();
  } else {
    loadFromDisk();
  }
}

if (!IS_VERCEL && !HAS_REDIS) {
  const saveTimer = setInterval(() => {
    saveCanvasToDisk(false);
  }, SAVE_INTERVAL_MS);
  if (typeof saveTimer.unref === 'function') {
    saveTimer.unref();
  }
}

export function getClientIp(req) {
  const headers = req?.headers || {};
  const forwarded = headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req?.socket?.remoteAddress || 'unknown';
}

function getRemainingCooldown(ip) {
  const lastPlaced = cooldownByIp.get(ip);
  if (!lastPlaced) {
    return 0;
  }
  const elapsed = Date.now() - lastPlaced;
  return elapsed < COOLDOWN_MS ? COOLDOWN_MS - elapsed : 0;
}

export function touchClient(clientId) {
  const now = Date.now();
  if (typeof clientId === 'string' && clientId.length > 0 && clientId.length <= 128) {
    activeClients.set(clientId, now);
  }
  for (const [id, lastSeen] of activeClients.entries()) {
    if (now - lastSeen > CLIENT_TTL_MS) {
      activeClients.delete(id);
    }
  }
  return Math.max(1, activeClients.size);
}

export async function getHealthInfo() {
  await ensureInitialized();
  const now = Date.now();
  for (const [id, lastSeen] of activeClients.entries()) {
    if (now - lastSeen > CLIENT_TTL_MS) {
      activeClients.delete(id);
    }
  }
  return {
    ok: true,
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    online: activeClients.size,
    storage: HAS_REDIS ? 'redis' : IS_VERCEL ? 'memory' : 'file'
  };
}

export async function getCanvasState(ip, clientId, sinceVersion) {
  await ensureInitialized();
  const onlineCount = touchClient(clientId);
  const remainingCooldownMs = getRemainingCooldown(ip);
  const parsedSince = Number(sinceVersion);

  if (Number.isInteger(parsedSince) && parsedSince === version) {
    return {
      unchanged: true,
      version,
      onlineCount,
      cooldownMs: COOLDOWN_MS,
      remainingCooldownMs
    };
  }

  return {
    unchanged: false,
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    pixels: Array.from(pixels),
    version,
    onlineCount,
    cooldownMs: COOLDOWN_MS,
    remainingCooldownMs
  };
}

export async function placePixel(ip, clientId, payload) {
  await ensureInitialized();
  const onlineCount = touchClient(clientId);

  if (!payload || typeof payload !== 'object') {
    return { ok: false, status: 400, reason: 'invalid' };
  }

  const { x, y, colorIndex } = payload;
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    !Number.isInteger(colorIndex) ||
    x < 0 ||
    x >= CANVAS_WIDTH ||
    y < 0 ||
    y >= CANVAS_HEIGHT ||
    colorIndex < 0 ||
    colorIndex >= PALETTE.length
  ) {
    return { ok: false, status: 400, reason: 'invalid' };
  }

  const remainingMs = getRemainingCooldown(ip);
  if (remainingMs > 0) {
    return {
      ok: false,
      status: 429,
      reason: 'cooldown',
      remainingMs,
      x,
      y,
      prevColorIndex: pixels[y * CANVAS_WIDTH + x]
    };
  }

  const now = Date.now();
  pixels[y * CANVAS_WIDTH + x] = colorIndex;
  version += 1;
  isDirty = true;
  cooldownByIp.set(ip, now);

  if (HAS_REDIS) {
    await saveToRedis();
  }

  return {
    ok: true,
    x,
    y,
    colorIndex,
    cooldownMs: COOLDOWN_MS,
    version,
    onlineCount
  };
}

export async function importCanvas(clientId, payload) {
  await ensureInitialized();
  const onlineCount = touchClient(clientId);

  if (
    !payload ||
    typeof payload !== 'object' ||
    !Array.isArray(payload.pixels) ||
    payload.pixels.length !== TOTAL_PIXELS
  ) {
    return { ok: false, status: 400, reason: 'invalid' };
  }

  for (let i = 0; i < TOTAL_PIXELS; i += 1) {
    const value = payload.pixels[i];
    if (!Number.isInteger(value) || value < 0 || value >= PALETTE.length) {
      return { ok: false, status: 400, reason: 'invalid' };
    }
  }

  for (let i = 0; i < TOTAL_PIXELS; i += 1) {
    pixels[i] = payload.pixels[i];
  }
  version += 1;
  isDirty = true;

  if (HAS_REDIS) {
    await saveToRedis();
  } else {
    saveCanvasToDisk(true);
  }

  return {
    ok: true,
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    version,
    onlineCount
  };
}
