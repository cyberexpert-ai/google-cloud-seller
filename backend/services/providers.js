'use strict';
// Admin-configured external providers (gift card supplier, automatic payout, UPI name lookup).
// The admin supplies the base URL, endpoint paths and API key. The key is stored encrypted and is never returned by the API.
// There is no built-in provider: each supplier has its own API, so paths and JSON field names are configurable.
const dns = require('dns').promises;
const net = require('net');
const db = require('../db');
const { encrypt, decrypt } = require('./crypto');
const KINDS = ['giftcard', 'payout', 'upi_verify'];
const AUTH_TYPES = ['header', 'bearer', 'basic', 'query', 'oauth_client', 'none'];
const allowPrivate = () => process.env.ALLOW_PRIVATE_PROVIDER_HOSTS === 'true';

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const x = ip.toLowerCase();
  return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80') || x.startsWith('::ffff:127.') || x.startsWith('::ffff:10.') || x.startsWith('::ffff:192.168.');
}
async function assertSafeUrl(raw) {
  let u; try { u = new URL(raw); } catch { throw new Error('Provider URL is not valid'); }
  if (u.protocol !== 'https:' && !(allowPrivate() && u.protocol === 'http:')) throw new Error('Provider URL must start with https://');
  if (u.username || u.password) throw new Error('Provider URL must not contain credentials');
  if (!allowPrivate()) {
    const addrs = net.isIP(u.hostname) ? [{ address: u.hostname }] : await dns.lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('Provider host is not allowed');
  }
  return u;
}
const getPath = (obj, p) => (p ? String(p).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj) : undefined);

async function getConfig(kind) {
  if (!KINDS.includes(kind)) throw new Error('Unknown provider kind');
  const r = (await db.query('SELECT * FROM provider_configs WHERE kind=$1', [kind])).rows[0];
  return r || { kind, name: 'custom', base_url: '', encrypted_key: null, config: {}, enabled: false };
}
async function publicConfig(kind) {
  const c = await getConfig(kind);
  return { kind, name: c.name, base_url: c.base_url, enabled: c.enabled, has_key: Boolean(c.encrypted_key), config: c.config || {} };
}
async function isEnabled(kind) { const c = await getConfig(kind); return Boolean(c.enabled && c.base_url); }

function sanitizeConfig(cfg) {
  return {
    paths: Object.fromEntries(Object.entries(cfg.paths || {}).filter(([, v]) => /^\/[\w\-./{}]*$/.test(String(v))).slice(0, 10)),
    auth_header: /^[A-Za-z0-9-]{1,40}$/.test(cfg.auth_header || '') ? cfg.auth_header : 'Authorization',
    auth_prefix: typeof cfg.auth_prefix === 'string' ? cfg.auth_prefix.slice(0, 20) : 'Bearer ',
    map: Object.fromEntries(Object.entries(cfg.map || {}).filter(([, v]) => /^[\w.\-]{0,60}$/.test(String(v))).slice(0, 12)),
    auth_type: AUTH_TYPES.includes(cfg.auth_type) ? cfg.auth_type : 'header',
    query_param: /^[A-Za-z0-9_-]{1,40}$/.test(cfg.query_param || '') ? cfg.query_param : 'api_key',
    timeout_ms: Math.min(60000, Math.max(1000, Number(cfg.timeout_ms) || 15000)),
    retries: Math.min(2, Math.max(0, Number(cfg.retries) || 0)),
    retry_safe: cfg.retry_safe === true || cfg.retry_safe === 'true',
    body_template: cleanTemplate(cfg.body_template),
    extra_headers: Object.fromEntries(Object.entries(cfg.extra_headers || {}).filter(([k, v]) => /^[A-Za-z0-9-]{1,40}$/.test(k) && !/^(host|content-length|authorization)$/i.test(k) && String(v).length <= 120).slice(0, 5)),
    oauth: {
      token_path: /^\/[\w\-./]{0,100}$/.test((cfg.oauth || {}).token_path || '') ? cfg.oauth.token_path : '',
      token_url: /^https:\/\/[\w.\-]+(:\d+)?\/[\w\-./]{0,100}$/.test((cfg.oauth || {}).token_url || '') ? cfg.oauth.token_url : '',
      token_field: /^[\w.\-]{1,40}$/.test((cfg.oauth || {}).token_field || '') ? cfg.oauth.token_field : 'access_token',
      extra: Object.fromEntries(Object.entries((cfg.oauth || {}).extra || {}).filter(([k, v]) => /^[\w-]{1,30}$/.test(k) && String(v).length <= 200).slice(0, 4)),
    },
    status: Object.fromEntries(['success', 'pending', 'failed'].map((k) => [k, String(((cfg.status || {})[k]) || '').toUpperCase().replace(/[^A-Z0-9_,\- ]/g, '').slice(0, 100)])),
  };
}
function cleanTemplate(t) {
  if (t === undefined || t === null || t === '') return '';
  const str = typeof t === 'string' ? t : JSON.stringify(t);
  if (str.length > 2000) throw new Error('Request body template is too long');
  try { JSON.parse(str); } catch { throw new Error('Request body template must be valid JSON'); }
  return str;
}

/** Fill {{name}} / {{name|number}} placeholders. A value that is exactly one placeholder keeps its type. */
function renderTemplate(str, vars) {
  const fill = (v) => {
    if (typeof v === 'string') {
      const m = /^\{\{(\w+)(\|number)?\}\}$/.exec(v);
      if (m) { const x = vars[m[1]]; return m[2] ? Number(x) : x; }
      return v.replace(/\{\{(\w+)\}\}/g, (_a, k) => (vars[k] === undefined ? '' : String(vars[k])));
    }
    if (Array.isArray(v)) return v.map(fill);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]));
    return v;
  };
  return fill(JSON.parse(str));
}

const tokenCache = new Map();
async function oauthToken(cfg, key) {
  const c = cfg.config || {}; const o = c.oauth || {};
  const cacheKey = `${cfg.base_url}|${require('crypto').createHash('sha256').update(key).digest('hex')}`;
  const hit = tokenCache.get(cacheKey); if (hit && hit.exp > Date.now()) return hit.token;
  const i = key.indexOf(':'); if (i < 1) throw new ProviderError('For OAuth the API key must be stored as client_id:client_secret');
  const url = o.token_url || `${cfg.base_url}${o.token_path || '/oauth/token'}`;
  await assertSafeUrl(url);
  let res;
  try {
    res = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(c.timeout_ms || 15000), headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ grant_type: 'client_credentials', client_id: key.slice(0, i), client_secret: key.slice(i + 1), ...(o.extra || {}) }) });
  } catch { throw new ProviderError('Could not get a token from the provider', { outcome: 'error' }); }
  const j = await res.json().catch(() => null);
  const token = j && getPath(j, o.token_field || 'access_token');
  if (!res.ok || !token) throw new ProviderError(`Provider token request failed (${res.status})`, { status: res.status });
  tokenCache.set(cacheKey, { token: String(token), exp: Date.now() + Math.max(30, Number(j.expires_in) || 300) * 1000 - 60000 });
  return String(token);
}

async function saveConfig(kind, { name, base_url, api_key, config, enabled }) {
  const cur = await getConfig(kind);
  const url = String(base_url ?? cur.base_url ?? '').trim().replace(/\/+$/, '');
  if (url) await assertSafeUrl(url);
  const clean = sanitizeConfig(config && typeof config === 'object' ? config : cur.config || {});
  const enc = api_key ? encrypt({ k: String(api_key) }) : cur.encrypted_key;
  if (enabled && (!url || !enc)) throw new Error('Set the URL and API key before enabling');
  await db.query(`INSERT INTO provider_configs(kind,name,base_url,encrypted_key,config,enabled,updated_at) VALUES ($1,$2,$3,$4,$5,$6,now())
    ON CONFLICT (kind) DO UPDATE SET name=$2, base_url=$3, encrypted_key=$4, config=$5, enabled=$6, updated_at=now()`,
  [kind, String(name || cur.name || 'custom').slice(0, 40), url, enc, clean, Boolean(enabled)]);
  return publicConfig(kind);
}

class ProviderError extends Error { constructor(msg, { outcome = 'error', status = null } = {}) { super(msg); this.outcome = outcome; this.httpStatus = status; } }

function authFor(cfg, key) {
  const c = cfg.config || {}; const t = c.auth_type || 'header'; const headers = {}; let query = null;
  if (t === 'none' || !key) return { headers, query };
  if (t === 'bearer') headers.Authorization = `Bearer ${key}`;
  else if (t === 'basic') headers.Authorization = `Basic ${Buffer.from(key).toString('base64')}`; // key stored as "user:password"
  else if (t === 'query') query = [c.query_param || 'api_key', key];
  else headers[c.auth_header || 'Authorization'] = `${c.auth_prefix ?? 'Bearer '}${key}`;
  return { headers, query };
}

async function logCall(row) {
  try {
    await db.query(`INSERT INTO provider_transactions(provider_kind,provider_id,op,reference,outcome,http_status,duration_ms,error,withdrawal_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [row.kind, row.providerId || null, row.op, row.reference || null, row.outcome, row.httpStatus || null, row.ms || null, row.error ? String(row.error).slice(0, 300) : null, row.withdrawalId || null]);
  } catch { /* logging must never break a payment flow */ }
}

/** One HTTP attempt. cfg = {base_url, encrypted_key, config, enabled}. Never logs or returns the key or the response body. */
async function once(cfg, method, path, payload) {
  const key = cfg.encrypted_key ? decrypt(cfg.encrypted_key).k : '';
  const a = authFor(cfg, key);
  if ((cfg.config || {}).auth_type === 'oauth_client') a.headers.Authorization = `Bearer ${await oauthToken(cfg, key)}`;
  const xh = {}; for (const [k, v] of Object.entries((cfg.config || {}).extra_headers || {})) xh[k] = String(v).replace(/\{\{request_id\}\}/g, require('crypto').randomUUID());
  const full = new URL(`${cfg.base_url}${path || ''}`);
  if (a.query) full.searchParams.set(a.query[0], a.query[1]);
  await assertSafeUrl(full.toString());
  let res;
  try {
    res = await fetch(full, {
      method, redirect: 'error', signal: AbortSignal.timeout((cfg.config || {}).timeout_ms || 15000),
      headers: { Accept: 'application/json', ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...xh, ...a.headers },
      body: method === 'POST' ? JSON.stringify(payload || {}) : undefined,
    });
  } catch (e) {
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new ProviderError('Provider timed out', { outcome: 'timeout' });
    throw new ProviderError('Could not reach the provider', { outcome: 'timeout' }); // connection failure: outcome unknown for a POST
  }
  const text = (await res.text()).slice(0, 200000);
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, ok: res.ok, json };
}

/** POST JSON with timeout, optional safe retries and a log row. Returns parsed JSON; throws ProviderError. */
async function requestJson(cfg, op, payload, meta = {}) {
  if (!cfg || !cfg.enabled || !cfg.base_url) throw new ProviderError('Provider is not enabled');
  let p = ((cfg.config || {}).paths || {})[op];
  if (!p) throw new ProviderError(`Provider path for "${op}" is not set`);
  p = p.replace(/\{(\w+)\}/g, (_a, k) => encodeURIComponent((meta.vars || {})[k] ?? ''));
  const method = meta.method || 'POST';
  const tries = 1 + ((cfg.config || {}).retry_safe ? (cfg.config || {}).retries || 0 : 0); // retry only when the admin states the provider de-duplicates by reference
  const started = Date.now(); let last;
  for (let i = 0; i < tries; i += 1) {
    try {
      const r = await once(cfg, method, p, payload);
      if (!r.ok) { last = new ProviderError(`Provider responded ${r.status}`, { status: r.status }); if (r.status >= 500 && i < tries - 1) continue; throw last; }
      if (!r.json || typeof r.json !== 'object') throw new ProviderError('Provider returned a non-JSON response', { status: r.status });
      await logCall({ ...meta, kind: meta.kind, op, outcome: 'ok', httpStatus: r.status, ms: Date.now() - started });
      return r.json;
    } catch (e) {
      last = e instanceof ProviderError ? e : new ProviderError(e.message);
      if (last.outcome === 'timeout' && i < tries - 1) continue;
      if (i === tries - 1 || !(last.httpStatus >= 500)) break;
    }
  }
  await logCall({ ...meta, kind: meta.kind, op, outcome: last.outcome, httpStatus: last.httpStatus, ms: Date.now() - started, error: last.message });
  throw last;
}

/** Connection test: GET base_url (+ paths.test when set). Any HTTP answer proves the host is reachable; 401/403 means the key was rejected. */
async function testConnection(cfg, meta = {}) {
  if (!cfg || !cfg.base_url) return { ok: false, reachable: false, message: 'Set the base URL first' };
  const started = Date.now();
  try {
    const r = await once({ ...cfg, config: { ...(cfg.config || {}), timeout_ms: Math.min(10000, (cfg.config || {}).timeout_ms || 10000) } }, 'GET', ((cfg.config || {}).paths || {}).test || '', null);
    const ms = Date.now() - started;
    await logCall({ ...meta, op: 'test', outcome: 'ok', httpStatus: r.status, ms });
    const denied = r.status === 401 || r.status === 403;
    return { ok: r.ok, reachable: true, http_status: r.status, ms, message: r.ok ? 'Connected' : denied ? 'Reached the provider but it rejected the credentials' : `Reached the provider (HTTP ${r.status}). Check the URL/path from the provider's documentation` };
  } catch (e) {
    await logCall({ ...meta, op: 'test', outcome: e.outcome || 'error', ms: Date.now() - started, error: e.message });
    return { ok: false, reachable: false, message: e.message };
  }
}

/** Legacy single-provider call by kind (payout, upi_verify and the original gift card supplier). */
async function callJson(kind, op, payload, meta = {}) { return requestJson(await getConfig(kind), op, payload, { kind, ...meta }); }
const mapped = (c, json, key, fallback) => getPath(json, (c.config.map || {})[key] || fallback);

// ---- multiple gift card providers (table gift_card_providers) ----
const gcPublic = (r) => ({ id: r.id, name: r.name, base_url: r.base_url, enabled: r.enabled, has_key: Boolean(r.encrypted_key), config: r.config || {} });
async function gcList() { return (await db.query('SELECT * FROM gift_card_providers ORDER BY created_at')).rows.map(gcPublic); }
async function gcGet(id) { return (await db.query('SELECT * FROM gift_card_providers WHERE id=$1', [id])).rows[0] || null; }
async function gcSave(id, { name, base_url, api_key, config, enabled }) {
  const cur = id ? await gcGet(id) : null; if (id && !cur) throw new Error('Provider not found');
  const url = String(base_url ?? cur?.base_url ?? '').trim().replace(/\/+$/, '');
  if (url) await assertSafeUrl(url);
  const clean = sanitizeConfig(config && typeof config === 'object' ? config : cur?.config || {});
  const enc = api_key ? encrypt({ k: String(api_key) }) : cur?.encrypted_key || null;
  const nm = String(name || cur?.name || '').trim().slice(0, 60); if (!nm) throw new Error('Provider name is required');
  if (enabled && (!url || (!enc && clean.auth_type !== 'none'))) throw new Error('Set the URL and API key before enabling');
  const r = cur
    ? await db.query('UPDATE gift_card_providers SET name=$2, base_url=$3, encrypted_key=$4, config=$5, enabled=$6, updated_at=now() WHERE id=$1 RETURNING *', [id, nm, url, enc, clean, Boolean(enabled)])
    : await db.query('INSERT INTO gift_card_providers(name,base_url,encrypted_key,config,enabled) VALUES ($1,$2,$3,$4,$5) RETURNING *', [nm, url, enc, clean, Boolean(enabled)]);
  return gcPublic(r.rows[0]);
}
async function gcDelete(id) { await db.query('DELETE FROM gift_card_providers WHERE id=$1', [id]); }

module.exports = { renderTemplate, gcList, gcGet, gcSave, gcDelete, ProviderError, requestJson, testConnection, logCall, AUTH_TYPES, sanitizeConfig, KINDS, getConfig, publicConfig, saveConfig, isEnabled, callJson, mapped, getPath, assertSafeUrl, isPrivateIp };
