import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import { isIntelligentUIEngine } from '../shared/agent-presentation';
import { readIntelligentUIConfig, saveIntelligentUIConfig } from './intelligent-ui-config';

const INVITE_COOKIE_NAME = 'sop_invite_session';
const DEFAULT_TTL_DAYS = 30;
const RATE_LIMIT_WINDOW_MS = 10 * 60_000;
const RATE_LIMIT_MAX_FAILURES = 10;

export interface InviteCodeRecord {
  code: string;
  maxUses: number | null;
  usedCount: number;
  expiresAt?: string;
  note?: string;
  disabled?: boolean;
  createdAt: string;
  lastUsedAt?: string;
}

export interface InviteGateRuntimeConfig {
  enabledOverride?: boolean;
  updatedAt?: string;
}

interface InviteGateStoreData {
  version: 1;
  config?: InviteGateRuntimeConfig;
  codes: InviteCodeRecord[];
  redeemedAccounts: Record<string, { code: string; redeemedAt: string }>;
}

interface InviteCookiePayload {
  v: 1;
  code: string;
  iat: number;
  exp: number;
}

export interface InviteGateOptions {
  dataDir: string;
  env?: NodeJS.ProcessEnv;
  resolveAccountId?: (req: Request) => Promise<string | false>;
  isAdmin?: (req: Request, accountId: string | false) => boolean;
}

export function normalizeInviteCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

function parseEnvCodes(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const codes: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const normalized = normalizeInviteCode(part);
    if (normalized.length >= 3 && normalized.length <= 64 && !seen.has(normalized)) {
      seen.add(normalized);
      codes.push(normalized);
    }
  }
  return codes;
}

function isHttpsRequest(req?: Request): boolean {
  return Boolean(
    req?.secure
      || String(req?.get('x-forwarded-proto') || '')
        .split(',')[0]
        .trim()
        .toLowerCase() === 'https',
  );
}

function parseCookieValues(req: Request, name: string): string[] {
  const values: string[] = [];
  const prefix = `${name}=`;
  for (const part of (req.headers.cookie || '').split(';')) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(prefix)) continue;
    const raw = trimmed.slice(prefix.length);
    if (!raw) continue;
    try {
      const decoded = decodeURIComponent(raw);
      if (decoded) values.push(decoded);
    } catch {
      /* ignore malformed cookie */
    }
  }
  return values;
}

function clientIp(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket.remoteAddress || 'unknown';
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateRandomInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  const chars = Array.from(bytes, byte => alphabet[byte % alphabet.length]);
  return `LAB-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

export function createInviteGate(options: InviteGateOptions) {
  const env = options.env || process.env;
  const dataDir = path.resolve(options.dataDir);
  const storePath = path.join(dataDir, 'invite-gate.json');
  const secretPath = path.join(dataDir, '.invite-secret');
  const envCodes = new Set(parseEnvCodes(env.SOP_INVITE_CODES));
  const explicitRequired = (env.SOP_INVITE_REQUIRED || '').trim().toLowerCase();
  const envEnabled = explicitRequired === 'true' || (explicitRequired !== 'false' && envCodes.size > 0);
  const ttlDaysRaw = Number(env.SOP_INVITE_TTL_DAYS || DEFAULT_TTL_DAYS);
  const ttlSeconds = Math.max(300, Math.round((Number.isFinite(ttlDaysRaw) && ttlDaysRaw > 0 ? ttlDaysRaw : DEFAULT_TTL_DAYS) * 86400));
  const adminToken = (env.SOP_INVITE_ADMIN_TOKEN || '').trim();

  let cachedSecret = '';
  function getSecret(): string {
    if (cachedSecret) return cachedSecret;
    const configured = (env.SOP_INVITE_SECRET || '').trim();
    if (configured.length >= 16) {
      cachedSecret = configured;
      return cachedSecret;
    }
    try {
      if (fs.existsSync(secretPath)) {
        const existing = fs.readFileSync(secretPath, 'utf8').trim();
        if (existing.length >= 32) {
          cachedSecret = existing;
          return cachedSecret;
        }
      }
    } catch {
      /* regenerate below */
    }
    const generated = crypto.randomBytes(32).toString('hex');
    try {
      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(secretPath, `${generated}\n`, { mode: 0o600 });
    } catch {
      /* keep in-memory secret if dataDir is read-only */
    }
    cachedSecret = generated;
    return cachedSecret;
  }

  function readStore(): InviteGateStoreData {
    try {
      if (fs.existsSync(storePath)) {
        const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8')) as Partial<InviteGateStoreData>;
        const rawConfig = parsed.config && typeof parsed.config === 'object' ? parsed.config : undefined;
        const config: InviteGateRuntimeConfig | undefined = rawConfig
          ? {
              ...(typeof rawConfig.enabledOverride === 'boolean' ? { enabledOverride: rawConfig.enabledOverride } : {}),
              ...(typeof rawConfig.updatedAt === 'string' && rawConfig.updatedAt ? { updatedAt: rawConfig.updatedAt } : {}),
            }
          : undefined;
        return {
          version: 1,
          ...(config && (config.enabledOverride !== undefined || config.updatedAt) ? { config } : {}),
          codes: Array.isArray(parsed.codes) ? parsed.codes : [],
          redeemedAccounts: parsed.redeemedAccounts && typeof parsed.redeemedAccounts === 'object' ? parsed.redeemedAccounts : {},
        };
      }
    } catch {
      /* fall back to empty store */
    }
    return { version: 1, codes: [], redeemedAccounts: {} };
  }

  function getEffectiveConfig(store: InviteGateStoreData = readStore()) {
    const override = typeof store.config?.enabledOverride === 'boolean' ? store.config.enabledOverride : null;
    return {
      enabled: override !== null ? override : envEnabled,
      source: (override !== null ? 'runtime' : 'env') as 'runtime' | 'env',
      envDefault: envEnabled,
      override,
      updatedAt: store.config?.updatedAt ?? null,
    };
  }

  function isEnabled(): boolean {
    return getEffectiveConfig().enabled;
  }

  function setEnabledOverride(nextOverride: boolean | null) {
    const store = readStore();
    if (nextOverride === null) {
      delete store.config;
    } else {
      store.config = {
        enabledOverride: nextOverride,
        updatedAt: new Date().toISOString(),
      };
    }
    writeStore(store);
    return getEffectiveConfig(store);
  }

  function writeStore(data: InviteGateStoreData): void {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const tmpPath = `${storePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmpPath, storePath);
  }

  function signToken(payload: InviteCookiePayload): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', getSecret()).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  function verifyToken(token: string): InviteCookiePayload | null {
    const dot = token.indexOf('.');
    if (dot <= 0 || dot === token.length - 1) return null;
    const encoded = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expected = crypto.createHmac('sha256', getSecret()).update(encoded).digest('base64url');
    if (!safeEqual(sig, expected)) return null;
    try {
      const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as InviteCookiePayload;
      if (payload.v !== 1 || typeof payload.code !== 'string' || !Number.isFinite(payload.exp)) return null;
      if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
      return payload;
    } catch {
      return null;
    }
  }

  function isCodeRevoked(code: string, store: InviteGateStoreData): boolean {
    if (envCodes.has(code)) return false;
    const record = store.codes.find(item => item.code === code);
    if (!record) return true;
    return Boolean(record.disabled);
  }

  function buildCookieHeader(token: string, maxAgeSeconds: number, req?: Request): string {
    const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
    return `${INVITE_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly${secureFlag}; SameSite=Lax; Max-Age=${Math.max(0, maxAgeSeconds)}`;
  }

  const failureBuckets = new Map<string, number[]>();
  function isRateLimited(ip: string): boolean {
    const now = Date.now();
    const entries = (failureBuckets.get(ip) || []).filter(ts => now - ts < RATE_LIMIT_WINDOW_MS);
    if (entries.length) failureBuckets.set(ip, entries);
    else failureBuckets.delete(ip);
    return entries.length >= RATE_LIMIT_MAX_FAILURES;
  }

  function recordFailure(ip: string): void {
    const now = Date.now();
    const entries = (failureBuckets.get(ip) || []).filter(ts => now - ts < RATE_LIMIT_WINDOW_MS);
    entries.push(now);
    failureBuckets.set(ip, entries);
  }

  function clearFailures(ip: string): void {
    failureBuckets.delete(ip);
  }

  function getVerifiedCookiePayload(req: Request, store: InviteGateStoreData): InviteCookiePayload | null {
    for (const raw of parseCookieValues(req, INVITE_COOKIE_NAME)) {
      const payload = verifyToken(raw);
      if (payload && !isCodeRevoked(payload.code, store)) return payload;
    }
    return null;
  }

  function isRequestAuthorized(req: Request, accountId?: string | false): boolean {
    const store = readStore();
    if (!getEffectiveConfig(store).enabled) return true;
    if (accountId && store.redeemedAccounts[accountId]) return true;
    const cookiePayload = getVerifiedCookiePayload(req, store);
    if (cookiePayload) {
      if (accountId && !store.redeemedAccounts[accountId]) {
        store.redeemedAccounts[accountId] = {
          code: cookiePayload.code,
          redeemedAt: new Date().toISOString(),
        };
        try { writeStore(store); } catch { /* non-fatal */ }
      }
      return true;
    }
    return false;
  }

  function redeemCode(rawCode: unknown, accountId?: string | false):
    | { ok: true; code: string; expiresAt: number; token: string }
    | { ok: false; status: number; error: string; reason: 'empty' | 'invalid' | 'disabled' | 'expired' | 'exhausted' } {
    const code = normalizeInviteCode(rawCode);
    if (!code) return { ok: false, status: 400, error: '请输入邀请码。', reason: 'empty' };

    const store = readStore();
    const now = new Date();
    const dynamicRecord = store.codes.find(item => item.code === code);
    const inEnv = envCodes.has(code);

    if (!inEnv && !dynamicRecord) {
      return { ok: false, status: 403, error: '邀请码无效，请核对后重试。', reason: 'invalid' };
    }

    if (dynamicRecord) {
      if (dynamicRecord.disabled) {
        return { ok: false, status: 403, error: '该邀请码已停用。', reason: 'disabled' };
      }
      if (dynamicRecord.expiresAt && new Date(dynamicRecord.expiresAt).getTime() <= now.getTime()) {
        return { ok: false, status: 403, error: '该邀请码已过期。', reason: 'expired' };
      }
      const alreadyBound = Boolean(accountId && store.redeemedAccounts[accountId]?.code === code);
      if (!alreadyBound && dynamicRecord.maxUses !== null && dynamicRecord.usedCount >= dynamicRecord.maxUses) {
        return { ok: false, status: 403, error: '该邀请码已达到使用次数上限。', reason: 'exhausted' };
      }
      if (!alreadyBound) {
        dynamicRecord.usedCount += 1;
        dynamicRecord.lastUsedAt = now.toISOString();
      }
    }

    if (accountId) {
      store.redeemedAccounts[accountId] = { code, redeemedAt: now.toISOString() };
    }

    if (dynamicRecord || accountId) {
      writeStore(store);
    }

    const iat = Math.floor(now.getTime() / 1000);
    const exp = iat + ttlSeconds;
    const token = signToken({ v: 1, code, iat, exp });
    return { ok: true, code, expiresAt: exp * 1000, token };
  }

  async function resolveAdmin(req: Request): Promise<boolean> {
    if (adminToken) {
      const headerToken = String(req.headers['x-invite-admin-token'] || '').trim();
      if (headerToken && safeEqual(headerToken, adminToken)) return true;
      const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1]?.trim() || '';
      if (bearer && safeEqual(bearer, adminToken)) return true;
    }
    const accountId = options.resolveAccountId ? await options.resolveAccountId(req).catch(() => false as const) : false;
    if (options.isAdmin) return options.isAdmin(req, accountId);
    return false;
  }

  function registerRoutes(app: Express): void {
    app.get('/api/invite/status', async (req, res) => {
      const isAdmin = await resolveAdmin(req);
      const store = readStore();
      const config = getEffectiveConfig(store);
      if (!config.enabled) {
        return res.json({ enabled: false, verified: true, isAdmin });
      }
      const accountId = options.resolveAccountId ? await options.resolveAccountId(req).catch(() => false as const) : false;
      const verified = isRequestAuthorized(req, accountId);
      return res.json({ enabled: true, verified, isAdmin });
    });

    app.post('/api/invite/verify', async (req, res) => {
      if (!isEnabled()) {
        return res.json({ ok: true, enabled: false, verified: true });
      }
      const ip = clientIp(req);
      if (isRateLimited(ip)) {
        return res.status(429).json({ error: '尝试次数过多，请 10 分钟后再试。', code: 'INVITE_RATE_LIMITED' });
      }
      const accountId = options.resolveAccountId ? await options.resolveAccountId(req).catch(() => false as const) : false;
      const result = redeemCode(req.body?.code, accountId);
      if (!result.ok) {
        recordFailure(ip);
        return res.status(result.status).json({ error: result.error, code: 'INVITE_INVALID', reason: result.reason });
      }
      clearFailures(ip);
      res.append('Set-Cookie', buildCookieHeader(result.token, ttlSeconds, req));
      return res.json({ ok: true, enabled: true, verified: true, expiresAt: result.expiresAt });
    });

    app.delete('/api/invite/session', (req, res) => {
      res.append('Set-Cookie', buildCookieHeader('', 0, req));
      return res.sendStatus(204);
    });

    app.get('/api/invite/admin/config', async (req, res) => {
      if (!(await resolveAdmin(req))) return res.status(403).json({ error: '无权管理动态配置。' });
      const store = readStore();
      const config = getEffectiveConfig(store);
      return res.set('Cache-Control', 'no-store').json({
        intelligentUI: readIntelligentUIConfig(dataDir),
        inviteGate: {
          ...config,
          envCodeCount: envCodes.size,
          dynamicCodeCount: store.codes.length,
          activeDynamicCodeCount: store.codes.filter(c => !c.disabled).length,
          redeemedAccountCount: Object.keys(store.redeemedAccounts).length,
        },
      });
    });

    app.patch('/api/invite/admin/config', async (req, res) => {
      if (!(await resolveAdmin(req))) return res.status(403).json({ error: '无权修改动态配置。' });
      if (req.body && Object.hasOwn(req.body, 'intelligentUIEngine')) {
        const engine = req.body.intelligentUIEngine;
        if (!isIntelligentUIEngine(engine) || Object.keys(req.body).length !== 1) {
          return res.status(400).json({ error: '请单独指定一个有效的 UI 方案。' });
        }
        return res.json({ ok: true, intelligentUI: saveIntelligentUIConfig(dataDir, engine) });
      }
      const rawEnabled = req.body?.enabled;
      if (rawEnabled !== null && typeof rawEnabled !== 'boolean') {
        return res.status(400).json({ error: 'enabled 必须为 true、false 或 null（恢复环境变量默认）。' });
      }
      const config = setEnabledOverride(rawEnabled);
      const store = readStore();
      return res.json({
        ok: true,
        inviteGate: {
          ...config,
          envCodeCount: envCodes.size,
          dynamicCodeCount: store.codes.length,
          activeDynamicCodeCount: store.codes.filter(c => !c.disabled).length,
          redeemedAccountCount: Object.keys(store.redeemedAccounts).length,
        },
      });
    });

    app.get('/api/invite/admin/codes', async (req, res) => {
      if (!(await resolveAdmin(req))) return res.status(403).json({ error: '无权管理邀请码。' });
      const store = readStore();
      const config = getEffectiveConfig(store);
      return res.json({
        enabled: config.enabled,
        source: config.source,
        envDefault: config.envDefault,
        override: config.override,
        updatedAt: config.updatedAt,
        envCodes: Array.from(envCodes),
        codes: store.codes,
        redeemedAccountCount: Object.keys(store.redeemedAccounts).length,
      });
    });

    app.post('/api/invite/admin/codes', async (req, res) => {
      if (!(await resolveAdmin(req))) return res.status(403).json({ error: '无权管理邀请码。' });
      const rawCode = typeof req.body?.code === 'string' && req.body.code.trim() ? req.body.code : generateRandomInviteCode();
      const code = normalizeInviteCode(rawCode);
      if (code.length < 3 || code.length > 64) {
        return res.status(400).json({ error: '邀请码长度需在 3 到 64 个字符之间。' });
      }
      const maxUsesRaw = req.body?.maxUses;
      let maxUses: number | null = null;
      if (maxUsesRaw !== undefined && maxUsesRaw !== null && maxUsesRaw !== '') {
        const parsed = Number(maxUsesRaw);
        if (!Number.isInteger(parsed) || parsed < 1) {
          return res.status(400).json({ error: 'maxUses 必须为正整数或留空（不限次数）。' });
        }
        maxUses = parsed;
      }
      const expiresAt = typeof req.body?.expiresAt === 'string' && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : undefined;
      if (expiresAt && Number.isNaN(new Date(expiresAt).getTime())) {
        return res.status(400).json({ error: 'expiresAt 时间格式无效。' });
      }
      const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : undefined;
      const store = readStore();
      if (store.codes.some(item => item.code === code)) {
        return res.status(409).json({ error: '该邀请码已存在。' });
      }
      const record: InviteCodeRecord = {
        code,
        maxUses,
        usedCount: 0,
        ...(expiresAt ? { expiresAt } : {}),
        ...(note ? { note } : {}),
        createdAt: new Date().toISOString(),
      };
      store.codes.unshift(record);
      writeStore(store);
      return res.status(201).json({ code: record });
    });

    app.delete('/api/invite/admin/codes/:code', async (req, res) => {
      if (!(await resolveAdmin(req))) return res.status(403).json({ error: '无权管理邀请码。' });
      const code = normalizeInviteCode(req.params.code);
      const store = readStore();
      const target = store.codes.find(item => item.code === code);
      if (!target) return res.status(404).json({ error: '未找到该邀请码。' });
      target.disabled = true;
      writeStore(store);
      return res.json({ ok: true, code: target });
    });

    app.post('/api/invite/admin/codes/:code/enable', async (req, res) => {
      if (!(await resolveAdmin(req))) return res.status(403).json({ error: '无权管理邀请码。' });
      const code = normalizeInviteCode(req.params.code);
      const store = readStore();
      const target = store.codes.find(item => item.code === code);
      if (!target) return res.status(404).json({ error: '未找到该邀请码。' });
      target.disabled = false;
      writeStore(store);
      return res.json({ ok: true, code: target });
    });
  }

  function middleware(req: Request, res: Response, next: NextFunction): void {
    if (!isEnabled()) return next();
    const accountId = typeof res.locals.skillOwnerId === 'string' ? res.locals.skillOwnerId : false;
    if (isRequestAuthorized(req, accountId)) return next();
    res.status(403).json({ error: '需要有效邀请码才能访问工作台。', code: 'INVITE_REQUIRED' });
  }

  return {
    get enabled() {
      return isEnabled();
    },
    isEnabled,
    getEffectiveConfig,
    setEnabledOverride,
    isRequestAuthorized,
    registerRoutes,
    middleware,
    redeemCode,
  };
}
