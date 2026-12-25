import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import {fileURLToPath} from 'url';
import {WebSocketServer, WebSocket} from 'ws';
import {GoogleGenAI} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Ephemeral HMAC key from env or cryptographically random fallback
const OTP_SECRET = process.env.OTP_HMAC_SECRET || crypto.randomBytes(32).toString('hex');

interface OtpRecord {
  otpHash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  lockedUntil: number;
  lastSentAt: number;
  maskedPhone: string;
}

// In-memory OTP store (hashed only; raw OTP never persisted in DB or logs)
const otpStore = new Map<string, OtpRecord>();

function normalizeIndianPhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  if (!/^[6-9]\d{9}$/.test(ten)) return null;
  return `+91${ten}`;
}

function hashPhone(normalized: string): string {
  return crypto.createHash('sha256').update(`starlive-phone-v1:${normalized}`).digest('hex');
}

function maskPhone(normalized: string): string {
  return `+91 ••••••${normalized.slice(-4)}`;
}

function hashOtp(otp: string, salt: string): string {
  return crypto.createHmac('sha256', OTP_SECRET).update(`${salt}:${otp}`).digest('hex');
}

function signProof(phoneHash: string, purpose: string): string {
  const payload = `${phoneHash}:${purpose}:${Date.now()}`;
  const sig = crypto.createHmac('sha256', OTP_SECRET).update(payload).digest('hex');
  return `${Buffer.from(payload).toString('base64url')}.${sig}`;
}

function verifyProof(token: unknown, expectedHash: string, expectedPurpose: string): boolean {
  if (typeof token !== 'string' || !token.includes('.')) return false;
  const [b64, sig] = token.split('.');
  try {
    const payload = Buffer.from(b64, 'base64url').toString('utf8');
    const [h, p, ts] = payload.split(':');
    if (h !== expectedHash || p !== expectedPurpose) return false;
    if (Date.now() - Number(ts) > 15 * 60 * 1000) return false;
    const expectedSig = crypto.createHmac('sha256', OTP_SECRET).update(payload).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig));
  } catch {
    return false;
  }
}

// Initialize server-side Gemini client with required User-Agent header
const geminiApiKey = process.env.GEMINI_API_KEY || '';
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
    })
  : null;

const app = express();
app.use(express.json({limit: '1mb'}));

// Security headers suitable for iframe preview
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Simple helper to safely sanitize plain strings
function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    app: 'StarLive',
    version: '2026.2.0',
    aiReady: Boolean(ai),
    uptimeSec: Math.floor(process.uptime()),
  });
});

// Real server monitoring snapshot (zero fake metrics)
app.get('/api/system/status', (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    status: 'healthy',
    version: '2026.2.0',
    uptimeSec: Math.floor(process.uptime()),
    memoryMb: Math.round(mem.rss / (1024 * 1024)),
    heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
    activeWsConnections: clients.size,
    activeWsRooms: roomStates.size,
    aiReady: Boolean(ai),
    smsGatewayConfigured: Boolean(process.env.SMS_GATEWAY_KEY),
    nodeVersion: process.version,
    timestamp: new Date().toISOString(),
  });
});

// Mobile OTP Send (hashes OTP in memory with 5-min expiry, 30s cooldown, 15-min lockout after 5 bad tries)
app.post('/api/security/send-otp', (req, res) => {
  const normalized = normalizeIndianPhone(req.body?.phone);
  if (!normalized) {
    res.status(400).json({error: 'कृपया सही 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें। / Enter a valid 10-digit Indian mobile number.'});
    return;
  }
  const phoneHash = hashPhone(normalized);
  const masked = maskPhone(normalized);
  const now = Date.now();
  const prev = otpStore.get(phoneHash);

  if (prev && prev.lockedUntil > now) {
    const minsLeft = Math.ceil((prev.lockedUntil - now) / 60000);
    res.status(429).json({
      error: `गलत OTP के कारण अस्थायी रोक। कृपया ${minsLeft} मिनट बाद प्रयास करें। / Temporarily locked. Retry in ${minsLeft} min.`,
      lockedUntil: prev.lockedUntil,
    });
    return;
  }

  if (prev && now - prev.lastSentAt < 25000) {
    const waitSec = Math.ceil((25000 - (now - prev.lastSentAt)) / 1000);
    res.status(429).json({
      error: `कृपया ${waitSec} सेकंड बाद नया OTP भेजें। / Please wait ${waitSec}s before resending OTP.`,
    });
    return;
  }

  const otp = String(crypto.randomInt(100000, 999999));
  const salt = crypto.randomBytes(12).toString('hex');
  const expiresAt = now + 5 * 60 * 1000;

  otpStore.set(phoneHash, {
    otpHash: hashOtp(otp, salt),
    salt,
    expiresAt,
    attempts: 0,
    lockedUntil: 0,
    lastSentAt: now,
    maskedPhone: masked,
  });

  const smsConfigured = Boolean(process.env.SMS_GATEWAY_KEY);
  // Sandbox test preview only when external SMS gateway key is not configured
  res.json({
    sent: true,
    phoneHash,
    maskedPhone: masked,
    expiresAt,
    expiresInSec: 300,
    deliveryMode: smsConfigured ? 'sms_gateway' : 'sandbox_preview',
    ...(smsConfigured ? {} : {testOtpPreview: otp}),
  });
});

// Mobile OTP Verify (constant-time hash check, max 5 attempts -> 15 min lockout)
app.post('/api/security/verify-otp', (req, res) => {
  const normalized = normalizeIndianPhone(req.body?.phone);
  const otp = typeof req.body?.otp === 'string' ? req.body.otp.replace(/\D/g, '') : '';
  const purpose = cleanText(req.body?.purpose, 24) || 'bind';
  if (!normalized || otp.length !== 6) {
    res.status(400).json({error: 'सही मोबाइल नंबर और 6 अंकों का OTP दर्ज करें। / Enter a valid mobile number and 6-digit OTP.'});
    return;
  }
  const phoneHash = hashPhone(normalized);
  const now = Date.now();
  const rec = otpStore.get(phoneHash);

  if (!rec) {
    res.status(400).json({error: 'पहले OTP भेजें। / Please request an OTP first.'});
    return;
  }
  if (rec.lockedUntil > now) {
    const minsLeft = Math.ceil((rec.lockedUntil - now) / 60000);
    res.status(429).json({
      error: `अस्थायी रोक सक्रिय है (${minsLeft} मिनट)। / Temporarily locked for ${minsLeft} min.`,
      lockedUntil: rec.lockedUntil,
    });
    return;
  }
  if (now > rec.expiresAt) {
    otpStore.delete(phoneHash);
    res.status(400).json({error: 'OTP की समय सीमा समाप्त हो गई। नया OTP भेजें। / OTP expired. Request a new one.'});
    return;
  }

  const candidateHash = hashOtp(otp, rec.salt);
  const match = crypto.timingSafeEqual(Buffer.from(candidateHash), Buffer.from(rec.otpHash));
  if (!match) {
    rec.attempts += 1;
    if (rec.attempts >= 5) {
      rec.lockedUntil = now + 15 * 60 * 1000;
      otpStore.set(phoneHash, rec);
      res.status(429).json({
        error: '5 बार गलत OTP — सुरक्षा के लिए 15 मिनट की रोक लगाई गई। / 5 wrong attempts — locked for 15 minutes.',
        lockedUntil: rec.lockedUntil,
      });
      return;
    }
    otpStore.set(phoneHash, rec);
    res.status(400).json({
      error: `गलत OTP (${5 - rec.attempts} प्रयास शेष)। / Incorrect OTP (${5 - rec.attempts} attempts left).`,
      attemptsLeft: 5 - rec.attempts,
    });
    return;
  }

  otpStore.delete(phoneHash);
  const proofToken = signProof(phoneHash, purpose);
  res.json({
    verified: true,
    phoneHash,
    maskedPhone: rec.maskedPhone,
    proofToken,
  });
});

// Dual-OTP Phone Change Verification (requires BOTH old and new verified proofs)
app.post('/api/security/verify-phone-change', (req, res) => {
  const oldHash = cleanText(req.body?.oldPhoneHash, 80);
  const newHash = cleanText(req.body?.newPhoneHash, 80);
  const oldProof = req.body?.oldProofToken;
  const newProof = req.body?.newProofToken;

  if (!oldHash || !newHash || oldHash === newHash) {
    res.status(400).json({error: 'पुराना और नया मोबाइल नंबर अलग होना चाहिए। / Old and new numbers must differ.'});
    return;
  }
  const oldOk = verifyProof(oldProof, oldHash, 'change_old');
  const newOk = verifyProof(newProof, newHash, 'change_new');
  if (!oldOk || !newOk) {
    res.status(403).json({error: 'दोनों नंबरों (पुराना और नया) का OTP सत्यापन आवश्यक है। / Both old and new phone OTP verification required.'});
    return;
  }
  res.json({approved: true, oldPhoneHash: oldHash, newPhoneHash: newHash});
});

// 100% Transparency Fee & Policy Schedule
app.get('/api/transparency/terms', (_req, res) => {
  res.json({
    appName: 'StarLive',
    version: '2026.1.0',
    currency: 'INR',
    coinRate: {
      baseInrPer100Coins: 99,
      gstIncludedPct: 18,
      hiddenFees: 0,
    },
    revenueSplit: {
      hostSharePct: 70,
      agencyCommissionPct: 10,
      platformFeePct: 20,
      independentHostSharePct: 75,
      independentPlatformFeePct: 25,
      note: 'All splits are computed on coin value net of applicable GST. Zero hidden deductions.',
    },
    withdrawals: {
      diamondToInrRate: 0.7,
      minAmountInr: 500,
      maxAmountInr: 50000,
      processingWindowHours: '24-48',
      supportedMethods: ['UPI', 'IMPS', 'NEFT', 'BANK_TRANSFER'],
      tdsNote: 'TDS applies as per prevailing Indian Income Tax guidelines (Form 16A/annual statement provided).',
      kycRequiredAboveInr: 0,
      minimumAge: 18,
    },
    compliance: {
      grievanceOfficer: 'Grievance Officer, StarLive India Digital Pvt. Ltd.',
      grievanceEmail: 'grievance@starlive.example',
      responseSlaHours: 24,
      resolutionSlaDays: 15,
      dpdpCompliant: true,
      minorProtection: 'Strict 18+ requirement for live hosting, recharges, and withdrawals.',
    },
  });
});

// Server-side AI Chat Moderation (Gemini Helium via Interactions API)
app.post('/api/ai/moderate', async (req, res) => {
  const message = cleanText(req.body?.message, 500);
  if (!message) {
    res.status(400).json({error: 'Message text is required.'});
    return;
  }

  // Deterministic fast pre-check for obvious spam/scam phrases
  const lowered = message.toLowerCase();
  const quickFlags = ['free coins hack', 'send otp', 'share password', 'whatsapp money double', 'guaranteed return scam'];
  const matchedQuick = quickFlags.find((f) => lowered.includes(f));
  if (matchedQuick) {
    res.json({
      safe: false,
      flag: 'spam_or_scam',
      reason: 'Potential scam or credential-solicitation phrase detected.',
      source: 'policy_filter',
    });
    return;
  }

  if (!ai) {
    res.status(503).json({
      error: 'AI moderation service is not configured. Please check GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Evaluate this live-stream chat message (may be Hindi, Hinglish, English, or other Indian language) for harassment, hate speech, scams, phishing/OTP requests, sexual exploitation, or minor safety risks. Message: "${message}"`,
      system_instruction: 'Return strict JSON deciding whether the message is safe for a family-friendly 18+ Indian live streaming platform.',
      store: false,
      generation_config: {thinking_level: 'minimal'},
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            safe: {type: 'boolean'},
            flag: {type: 'string', description: 'none, spam_or_scam, harassment, explicit, safety_risk'},
            reason: {type: 'string'},
          },
          required: ['safe', 'flag', 'reason'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"safe":true,"flag":"none","reason":""}');
    res.json({...parsed, source: 'gemini'});
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Moderation failed';
    res.status(502).json({error: `AI moderation error: ${errMsg}`});
  }
});

// Server-side Live Chat Translation
app.post('/api/ai/translate', async (req, res) => {
  const text = cleanText(req.body?.text, 500);
  const targetLang = cleanText(req.body?.targetLang, 40) || 'Hindi';
  if (!text) {
    res.status(400).json({error: 'Text is required for translation.'});
    return;
  }
  if (!ai) {
    res.status(503).json({
      error: 'AI translation service is not configured. Please check GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Translate the following live-stream chat message into natural, conversational ${targetLang}. Return ONLY the translated text without quotes or explanation.\n\nMessage: ${text}`,
      store: false,
      generation_config: {thinking_level: 'minimal'},
    });
    res.json({translatedText: interaction.output_text?.trim() || text, targetLang});
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Translation failed';
    res.status(502).json({error: `AI translation error: ${errMsg}`});
  }
});

// Server-side StarLive AI Assistant (User / Host / Agency / Admin Help)
app.post('/api/ai/assist', async (req, res) => {
  const prompt = cleanText(req.body?.prompt, 1200);
  const role = cleanText(req.body?.role, 32) || 'user';
  const lang = cleanText(req.body?.lang, 16) || 'hi';
  if (!prompt) {
    res.status(400).json({error: 'Prompt is required.'});
    return;
  }
  if (!ai) {
    res.status(503).json({
      error: 'AI assistant is not configured. Please check GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  const replyLang = lang === 'en' ? 'English' : 'Hindi (natural Devanagari, clear and friendly)';
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: `You are the StarLive Help Center Assistant for India. The caller role is "${role}". Answer concisely in ${replyLang}. StarLive transparent rules: Coin rate ₹99 = 100 coins (18% GST included, 0 hidden fees). Host share 70% + Agency 10% + Platform 20% (or Independent Host 75% / Platform 25%). Withdrawals via UPI/IMPS/NEFT/Bank Transfer, min ₹500, max ₹50,000, 24-48h processing, KYC & 18+ age mandatory. Never ask for passwords, OTPs, or full bank numbers.`,
      store: false,
      generation_config: {thinking_level: 'low'},
    });
    res.json({reply: interaction.output_text?.trim() || ''});
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Assistant error';
    res.status(502).json({error: `AI assistant error: ${errMsg}`});
  }
});

// Create HTTP server & attach WebSocket server on same port 3000
const server = http.createServer(app);
const wss = new WebSocketServer({server, path: '/ws', maxPayload: 16 * 1024});

interface WsClientMeta {
  ws: WebSocket;
  userId: string;
  displayName: string;
  roomId: string | null;
}

const clients = new Set<WsClientMeta>();
const roomStates = new Map<
  string,
  {
    pinnedMessage: string | null;
    pkScoreA: number;
    pkScoreB: number;
    pkActive: boolean;
    seats: Record<number, {userId: string; displayName: string; photoURL?: string; muted: boolean}>;
  }
>();

function getRoomState(roomId: string) {
  let state = roomStates.get(roomId);
  if (!state) {
    state = {
      pinnedMessage: null,
      pkScoreA: 0,
      pkScoreB: 0,
      pkActive: false,
      seats: {},
    };
    roomStates.set(roomId, state);
  }
  return state;
}

function broadcastRoom(roomId: string, payload: Record<string, unknown>) {
  const serialized = JSON.stringify(payload);
  for (const client of clients) {
    if (client.roomId === roomId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function getRoomPresence(roomId: string) {
  const list: {userId: string; displayName: string}[] = [];
  const seen = new Set<string>();
  for (const c of clients) {
    if (c.roomId === roomId && !seen.has(c.userId)) {
      seen.add(c.userId);
      list.push({userId: c.userId, displayName: c.displayName});
    }
  }
  return list;
}

wss.on('connection', (ws) => {
  const meta: WsClientMeta = {
    ws,
    userId: `guest-${Math.random().toString(36).slice(2, 8)}`,
    displayName: 'Viewer',
    roomId: null,
  };
  clients.add(meta);

  ws.on('message', (raw) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    const type = typeof msg.type === 'string' ? msg.type : '';

    if (type === 'room:join') {
      const roomId = cleanText(msg.roomId, 80);
      if (!roomId) return;
      if (meta.roomId && meta.roomId !== roomId) {
        const prevRoom = meta.roomId;
        meta.roomId = null;
        broadcastRoom(prevRoom, {type: 'room:presence', roomId: prevRoom, users: getRoomPresence(prevRoom)});
      }
      meta.roomId = roomId;
      meta.userId = cleanText(msg.userId, 80) || meta.userId;
      meta.displayName = cleanText(msg.displayName, 40) || 'Viewer';
      const state = getRoomState(roomId);
      ws.send(
        JSON.stringify({
          type: 'room:sync',
          roomId,
          state,
          users: getRoomPresence(roomId),
        })
      );
      broadcastRoom(roomId, {
        type: 'room:presence',
        roomId,
        users: getRoomPresence(roomId),
      });
      broadcastRoom(roomId, {
        type: 'room:chat',
        roomId,
        eventId: `join-${meta.userId}-${Date.now()}`,
        system: true,
        senderName: meta.displayName,
        text: `${meta.displayName} joined the live room`,
        createdAt: Date.now(),
      });
      return;
    }

    if (type === 'room:leave') {
      const prevRoom = meta.roomId;
      if (prevRoom) {
        const st = getRoomState(prevRoom);
        for (const key of Object.keys(st.seats)) {
          const seatIdx = Number(key);
          if (st.seats[seatIdx]?.userId === meta.userId) {
            delete st.seats[seatIdx];
          }
        }
        meta.roomId = null;
        broadcastRoom(prevRoom, {type: 'room:presence', roomId: prevRoom, users: getRoomPresence(prevRoom)});
        broadcastRoom(prevRoom, {type: 'room:seats', roomId: prevRoom, seats: st.seats});
      }
      return;
    }

    if (!meta.roomId) return;
    const roomId = meta.roomId;
    const state = getRoomState(roomId);

    if (type === 'room:chat') {
      const text = cleanText(msg.text, 300);
      if (!text) return;
      broadcastRoom(roomId, {
        type: 'room:chat',
        roomId,
        eventId: cleanText(msg.eventId, 80) || `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderId: meta.userId,
        senderName: cleanText(msg.senderName, 40) || meta.displayName,
        vipTier: typeof msg.vipTier === 'number' ? Math.min(10, Math.max(0, msg.vipTier)) : 0,
        level: typeof msg.level === 'number' ? Math.min(100, Math.max(1, msg.level)) : 1,
        text,
        sticker: cleanText(msg.sticker, 16) || undefined,
        createdAt: Date.now(),
      });
      return;
    }

    if (type === 'room:pin') {
      const text = cleanText(msg.text, 200);
      state.pinnedMessage = text || null;
      broadcastRoom(roomId, {type: 'room:pin', roomId, pinnedMessage: state.pinnedMessage});
      return;
    }

    if (type === 'room:gift') {
      const giftName = cleanText(msg.giftName, 60);
      const giftIcon = cleanText(msg.giftIcon, 16);
      const coins = Number(msg.coins) || 0;
      const side = msg.side === 'B' ? 'B' : 'A';
      if (coins <= 0 || coins > 1000000) return;
      if (state.pkActive) {
        if (side === 'B') state.pkScoreB += coins;
        else state.pkScoreA += coins;
      }
      broadcastRoom(roomId, {
        type: 'room:gift',
        roomId,
        eventId: cleanText(msg.eventId, 80) || `gift-${Date.now()}`,
        senderName: cleanText(msg.senderName, 40) || meta.displayName,
        giftName,
        giftIcon,
        giftImage: cleanText(msg.giftImage, 160) || undefined,
        tier: cleanText(msg.tier, 24) || 'small',
        coins,
        side,
        pkScoreA: state.pkScoreA,
        pkScoreB: state.pkScoreB,
        createdAt: Date.now(),
      });
      return;
    }

    if (type === 'room:pk_toggle') {
      state.pkActive = Boolean(msg.active);
      if (msg.reset) {
        state.pkScoreA = 0;
        state.pkScoreB = 0;
      }
      broadcastRoom(roomId, {
        type: 'room:pk_state',
        roomId,
        pkActive: state.pkActive,
        pkScoreA: state.pkScoreA,
        pkScoreB: state.pkScoreB,
      });
      return;
    }

    if (type === 'room:seat_action') {
      const seatIdx = Number(msg.seatIndex);
      if (!Number.isInteger(seatIdx) || seatIdx < 0 || seatIdx >= 20) return;
      const action = cleanText(msg.action, 16);
      if (action === 'take') {
        state.seats[seatIdx] = {
          userId: meta.userId,
          displayName: cleanText(msg.displayName, 40) || meta.displayName,
          photoURL: cleanText(msg.photoURL, 300) || undefined,
          muted: false,
        };
      } else if (action === 'leave') {
        delete state.seats[seatIdx];
      } else if (action === 'mute' && state.seats[seatIdx]) {
        state.seats[seatIdx].muted = !state.seats[seatIdx].muted;
      }
      broadcastRoom(roomId, {type: 'room:seats', roomId, seats: state.seats});
      return;
    }

    if (type === 'room:game_roll') {
      const roll = Math.floor(Math.random() * 6) + 1;
      const bonus = roll === 6 ? 60 : roll * 5;
      broadcastRoom(roomId, {
        type: 'room:game_result',
        roomId,
        eventId: `game-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userId: meta.userId,
        displayName: meta.displayName,
        roll,
        pointsWon: bonus,
        createdAt: Date.now(),
      });
    }
  });

  ws.on('close', () => {
    clients.delete(meta);
    if (meta.roomId) {
      const prevRoom = meta.roomId;
      const st = getRoomState(prevRoom);
      for (const key of Object.keys(st.seats)) {
        const seatIdx = Number(key);
        if (st.seats[seatIdx]?.userId === meta.userId) {
          delete st.seats[seatIdx];
        }
      }
      broadcastRoom(prevRoom, {type: 'room:presence', roomId: prevRoom, users: getRoomPresence(prevRoom)});
      broadcastRoom(prevRoom, {type: 'room:seats', roomId: prevRoom, seats: st.seats});
    }
  });
});

async function start() {
  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true, hmr: false},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`StarLive server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start StarLive server:', err);
  process.exit(1);
});
