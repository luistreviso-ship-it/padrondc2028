import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import { promisify } from 'node:util';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient, type Client, type InValue } from '@libsql/client';

const scryptAsync = promisify(crypto.scrypt);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;
const SCHEMA_CACHE_TTL_MS = 5 * 60 * 1000;
const COUNT_CACHE_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface ColumnInfo {
  cid: number;
  name: string;
  type: string;
  notnull: boolean;
  pk: boolean;
  fromRelation?: boolean;
}

interface IndexInfo {
  name: string;
  unique: boolean;
  origin: string;
  columns: string[];
}

interface TableSummary {
  name: string;
  hasCedulaColumn: boolean;
  cedulaColumn: string | null;
  columnCount: number;
}

interface DistritosRelationInfo {
  sourceTable: string;
  sourceDepartCol: string;
  sourceDistritoCol: string;
  lookupTable: string;
  lookupDepartCol: string;
  lookupDistritoCol: string;
  departDesCol: string | null;
  distritoDesCol: string | null;
}

interface DiscoveredSchema {
  tables: TableSummary[];
  activeTable: string;
  cedulaColumn: string | null;
  cedulaColumnType: string | null;
  baseColumns: ColumnInfo[];
  columns: ColumnInfo[];
  indexes: IndexInfo[];
  hasCedulaIndex: boolean;
  relation: DistritosRelationInfo | null;
}

interface DistritoEntry {
  departDes: string | null;
  distritoDes: string | null;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const schemaCache = new Map<string, CacheEntry<DiscoveredSchema>>();
const countCache = new Map<string, CacheEntry<number>>();

function isSafeIdentifier(value: string): boolean {
  return IDENTIFIER_REGEX.test(value);
}

function quoteIdent(identifier: string): string {
  if (!isSafeIdentifier(identifier)) {
    throw new Error(`Identificador SQL inválido: ${identifier}`);
  }
  return `"${identifier}"`;
}

function getTursoConfig(): { url: string; authToken?: string; defaultTable?: string } | null {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (!url) {
    return null;
  }
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim() || undefined;
  const defaultTable = process.env.TURSO_TABLE_NAME?.trim() || undefined;
  return { url, authToken, defaultTable };
}

let cachedClient: Client | null = null;
let cachedConfigKey = '';
let appTablesInitPromise: Promise<void> | null = null;
let appTablesInitKey = '';

function getTursoClient(): Client {
  const config = getTursoConfig();
  if (!config) {
    throw new Error('TURSO_NOT_CONFIGURED');
  }
  const key = `${config.url}|${config.authToken ?? ''}`;
  if (!cachedClient || cachedConfigKey !== key) {
    cachedClient = createClient({
      url: config.url,
      authToken: config.authToken,
    });
    cachedConfigKey = key;
    appTablesInitPromise = null;
    appTablesInitKey = '';
    schemaCache.clear();
    countCache.clear();
    distritosMapsCache.clear();
    distritosCatalogCache.clear();
  }
  return cachedClient;
}

type UserRole = 'admin' | 'supervisor' | 'consultor' | 'personalizado';

interface UserPermissions {
  canLookup: boolean;
  canExplorer: boolean;
  canBatch: boolean;
  canExport: boolean;
  canSchema: boolean;
  canManageUsers: boolean;
  canCustomizeSite: boolean;
}

interface AppUserRecord {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  permissions: UserPermissions;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

interface SiteSettings {
  organizationLabel: string;
  movementLabel: string;
  mainTitle: string;
  subtitle: string;
  sidebarBrand: string;
  sidebarFooterTitle: string;
  sidebarFooterSubtitle: string;
  lookupSectionTitle: string;
  lookupButtonText: string;
  searchPlaceholder: string;
  footerProgramInfo: string;
  footerDeveloperInfo: string;
  contactEmail: string;
  contactWhatsapp: string;
  bannerImageUrl: string;
  faviconImageUrl: string;
  coverBgColor: string;
  coverTextColor: string;
  coverAccentColor: string;
  pageBgColor: string;
  cardBgColor: string;
  primaryButtonColor: string;
  sidebarBgColor: string;
  nPartidoColor: string;
  fieldLabels: Record<string, string>;
}

const DEFAULT_SITE_SETTINGS: SiteSettings = {
  organizationLabel: 'ANR - Partido Colorado',
  movementLabel: 'Movimiento Colorado Añetete / Arnoldo Wiens Presidente 2028',
  mainTitle: 'Padrón General 2026 - Dani Centurión Senador 2028',
  subtitle: 'Consulta directa indexada por N_CEDULA',
  sidebarBrand: 'ANR · Partido Colorado',
  sidebarFooterTitle: 'Movimiento Colorado Añetete',
  sidebarFooterSubtitle: 'Arnoldo Wiens Presidente 2028',
  lookupSectionTitle: 'Consulta de Padrón',
  lookupButtonText: 'Consultar',
  searchPlaceholder: 'Ingresa número de N_CEDULA (ej. 1234567)',
  footerProgramInfo: 'Padrón General 2026 · Sistema de Consulta Electoral',
  footerDeveloperInfo: 'Desarrollado por Luis Treviso',
  contactEmail: 'luistreviso@gmail.com',
  contactWhatsapp: '',
  bannerImageUrl: '/assets/images/senator_campaign_banner_1795825955697.jpg',
  faviconImageUrl: '/assets/images/padron_anr_favicon_1795825954614.jpg',
  coverBgColor: '#0A0A0A',
  coverTextColor: '#FFFFFF',
  coverAccentColor: '#B91C1C',
  pageBgColor: '#F5F5F5',
  cardBgColor: '#FFFFFF',
  primaryButtonColor: '#B91C1C',
  sidebarBgColor: '#0A0A0A',
  nPartidoColor: '#B91C1C',
  fieldLabels: {},
};

const ROLE_PRESETS: Record<UserRole, UserPermissions> = {
  admin: {
    canLookup: true,
    canExplorer: true,
    canBatch: true,
    canExport: true,
    canSchema: true,
    canManageUsers: true,
    canCustomizeSite: true,
  },
  supervisor: {
    canLookup: true,
    canExplorer: true,
    canBatch: true,
    canExport: true,
    canSchema: false,
    canManageUsers: false,
    canCustomizeSite: false,
  },
  consultor: {
    canLookup: true,
    canExplorer: false,
    canBatch: false,
    canExport: false,
    canSchema: false,
    canManageUsers: false,
    canCustomizeSite: false,
  },
  personalizado: {
    canLookup: true,
    canExplorer: false,
    canBatch: false,
    canExport: false,
    canSchema: false,
    canManageUsers: false,
    canCustomizeSite: false,
  },
};

function normalizeRole(role: unknown): UserRole {
  if (role === 'admin' || role === 'supervisor' || role === 'consultor' || role === 'personalizado') {
    return role;
  }
  return 'consultor';
}

function normalizePermissions(role: UserRole, input: unknown): UserPermissions {
  if (role === 'admin') {
    return { ...ROLE_PRESETS.admin };
  }
  const base = { ...ROLE_PRESETS[role] };
  if (input && typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (typeof obj.canLookup === 'boolean') base.canLookup = obj.canLookup;
    if (typeof obj.canExplorer === 'boolean') base.canExplorer = obj.canExplorer;
    if (typeof obj.canBatch === 'boolean') base.canBatch = obj.canBatch;
    if (typeof obj.canExport === 'boolean') base.canExport = obj.canExport;
    if (typeof obj.canSchema === 'boolean') base.canSchema = obj.canSchema;
    if (typeof obj.canManageUsers === 'boolean') base.canManageUsers = obj.canManageUsers;
    if (typeof obj.canCustomizeSite === 'boolean') base.canCustomizeSite = obj.canCustomizeSite;
  }
  return base;
}

function sanitizeText(val: unknown, fallback: string, maxLen = 160): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function sanitizeOptionalEmail(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim().slice(0, 120);
  if (!trimmed) return '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : fallback;
}

function sanitizeOptionalPhone(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim().slice(0, 32);
  if (!trimmed) return '';
  return trimmed.replace(/[^\d+\s()-]/g, '').trim();
}

function sanitizeColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return HEX_COLOR_REGEX.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

function sanitizeImageSource(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 2_000_000) return fallback;
  if (trimmed.includes('..')) return fallback;

  // Safe local project image asset (rewrite legacy /src/assets/ paths to public /assets/)
  if (/^\/(?:src\/)?assets\/[A-Za-z0-9_./-]+\.(?:png|jpe?g|webp|ico)$/i.test(trimmed)) {
    return trimmed.startsWith('/src/assets/') ? trimmed.replace(/^\/src\/assets\//, '/assets/') : trimmed;
  }

  // Safe raster base64 data URI (explicitly exclude SVG to prevent script injection)
  if (
    /^data:image\/(?:png|jpeg|jpg|webp|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/i.test(
      trimmed
    )
  ) {
    return trimmed;
  }

  // Safe HTTP/HTTPS image URL
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }

  return fallback;
}

function sanitizeSiteSettings(input: unknown): SiteSettings {
  const obj = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const rawLabels =
    obj.fieldLabels && typeof obj.fieldLabels === 'object'
      ? (obj.fieldLabels as Record<string, unknown>)
      : {};
  const fieldLabels: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawLabels)) {
    if (typeof k === 'string' && typeof v === 'string' && k.trim().length > 0 && k.trim().length <= 64) {
      const cleanVal = v.trim().slice(0, 80);
      if (cleanVal.length > 0) {
        fieldLabels[k.trim()] = cleanVal;
      }
    }
  }

  return {
    organizationLabel: sanitizeText(obj.organizationLabel, DEFAULT_SITE_SETTINGS.organizationLabel),
    movementLabel: sanitizeText(obj.movementLabel, DEFAULT_SITE_SETTINGS.movementLabel, 200),
    mainTitle: sanitizeText(obj.mainTitle, DEFAULT_SITE_SETTINGS.mainTitle, 200),
    subtitle: sanitizeText(obj.subtitle, DEFAULT_SITE_SETTINGS.subtitle, 200),
    sidebarBrand: sanitizeText(obj.sidebarBrand, DEFAULT_SITE_SETTINGS.sidebarBrand, 100),
    sidebarFooterTitle: sanitizeText(obj.sidebarFooterTitle, DEFAULT_SITE_SETTINGS.sidebarFooterTitle, 120),
    sidebarFooterSubtitle: sanitizeText(obj.sidebarFooterSubtitle, DEFAULT_SITE_SETTINGS.sidebarFooterSubtitle, 120),
    lookupSectionTitle: sanitizeText(obj.lookupSectionTitle, DEFAULT_SITE_SETTINGS.lookupSectionTitle, 120),
    lookupButtonText: sanitizeText(obj.lookupButtonText, DEFAULT_SITE_SETTINGS.lookupButtonText, 60),
    searchPlaceholder: sanitizeText(obj.searchPlaceholder, DEFAULT_SITE_SETTINGS.searchPlaceholder, 140),
    footerProgramInfo: sanitizeText(obj.footerProgramInfo, DEFAULT_SITE_SETTINGS.footerProgramInfo, 200),
    footerDeveloperInfo: sanitizeText(obj.footerDeveloperInfo, DEFAULT_SITE_SETTINGS.footerDeveloperInfo, 160),
    contactEmail: sanitizeOptionalEmail(obj.contactEmail, DEFAULT_SITE_SETTINGS.contactEmail),
    contactWhatsapp: sanitizeOptionalPhone(obj.contactWhatsapp, DEFAULT_SITE_SETTINGS.contactWhatsapp),
    bannerImageUrl: sanitizeImageSource(obj.bannerImageUrl, DEFAULT_SITE_SETTINGS.bannerImageUrl),
    faviconImageUrl: sanitizeImageSource(obj.faviconImageUrl, DEFAULT_SITE_SETTINGS.faviconImageUrl),
    coverBgColor: sanitizeColor(obj.coverBgColor, DEFAULT_SITE_SETTINGS.coverBgColor),
    coverTextColor: sanitizeColor(obj.coverTextColor, DEFAULT_SITE_SETTINGS.coverTextColor),
    coverAccentColor: sanitizeColor(obj.coverAccentColor, DEFAULT_SITE_SETTINGS.coverAccentColor),
    pageBgColor: sanitizeColor(obj.pageBgColor, DEFAULT_SITE_SETTINGS.pageBgColor),
    cardBgColor: sanitizeColor(obj.cardBgColor, DEFAULT_SITE_SETTINGS.cardBgColor),
    primaryButtonColor: sanitizeColor(obj.primaryButtonColor, DEFAULT_SITE_SETTINGS.primaryButtonColor),
    sidebarBgColor: sanitizeColor(obj.sidebarBgColor, DEFAULT_SITE_SETTINGS.sidebarBgColor),
    nPartidoColor: sanitizeColor(obj.nPartidoColor, DEFAULT_SITE_SETTINGS.nPartidoColor),
    fieldLabels,
  };
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function extractClientIp(req: Request): string {
  const vercelForwarded = req.headers['x-vercel-forwarded-for'];
  const rawVercelForwarded = Array.isArray(vercelForwarded) ? vercelForwarded[0] : vercelForwarded;
  const firstVercelForwarded =
    typeof rawVercelForwarded === 'string' ? rawVercelForwarded.split(',')[0]?.trim() : '';
  const forwarded = req.headers['x-forwarded-for'];
  const rawForwarded = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const firstForwarded = typeof rawForwarded === 'string' ? rawForwarded.split(',')[0]?.trim() : '';
  const realIpHeader = req.headers['x-real-ip'];
  const cfIpHeader = req.headers['cf-connecting-ip'];
  const rawIp =
    firstVercelForwarded ||
    firstForwarded ||
    (typeof cfIpHeader === 'string' ? cfIpHeader.trim() : '') ||
    (typeof realIpHeader === 'string' ? realIpHeader.trim() : '') ||
    req.ip ||
    req.socket?.remoteAddress ||
    '';

  let clean = rawIp.trim();
  if (clean.startsWith('::ffff:')) {
    clean = clean.slice(7);
  }
  if (clean === '::1') {
    clean = '127.0.0.1';
  }
  clean = clean.replace(/[\r\n\t\x00-\x1f]/g, '').slice(0, 64);
  return clean || 'desconocida';
}

function extractUserAgent(req: Request): string {
  const ua = req.headers['user-agent'];
  if (typeof ua !== 'string') return '';
  return ua.replace(/[\r\n\t\x00-\x1f]/g, ' ').trim().slice(0, 200);
}

function getParaguayDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Asuncion',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function formatDateShortEsPy(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

async function recordQueryLog(
  client: Client,
  req: Request,
  user: AppUserRecord | undefined,
  queryType: 'lookup' | 'explorer' | 'batch' | 'export',
  queryTarget: string,
  resultCount: number
): Promise<void> {
  try {
    await ensureAppTables(client);
    const now = new Date();
    const id = crypto.randomUUID();
    const ip = extractClientIp(req);
    const userAgent = extractUserAgent(req);
    const queryDate = getParaguayDateString(now);
    await client.execute({
      sql: `INSERT INTO "__padron_query_logs" (id, user_id, username, query_type, query_target, result_count, ip_address, user_agent, created_at, query_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id,
        user?.id ?? '',
        user?.username ?? 'anon',
        queryType,
        queryTarget.slice(0, 120),
        Math.max(0, Math.trunc(resultCount)),
        ip,
        userAgent,
        now.toISOString(),
        queryDate,
      ],
    });
  } catch (err) {
    console.warn('[Analytics Log Warning]', err instanceof Error ? err.message : err);
  }
}

async function ensureAppTables(client: Client): Promise<void> {
  if (appTablesInitPromise && appTablesInitKey === cachedConfigKey) {
    return appTablesInitPromise;
  }
  appTablesInitKey = cachedConfigKey;
  appTablesInitPromise = (async () => {
    await client.execute(`
      CREATE TABLE IF NOT EXISTS "__padron_app_users" (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        permissions_json TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    await client.execute(`
      CREATE TABLE IF NOT EXISTS "__padron_app_sessions" (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        ip_address TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        last_seen_at INTEGER NOT NULL DEFAULT 0
      )
    `);
    try {
      const sessionColsRes = await client.execute(`PRAGMA table_info("__padron_app_sessions")`);
      const existingCols = new Set(
        sessionColsRes.rows.map((r) => String(r.name ?? '').toLowerCase())
      );
      if (!existingCols.has('ip_address')) {
        await client.execute(
          `ALTER TABLE "__padron_app_sessions" ADD COLUMN ip_address TEXT NOT NULL DEFAULT ''`
        );
      }
      if (!existingCols.has('user_agent')) {
        await client.execute(
          `ALTER TABLE "__padron_app_sessions" ADD COLUMN user_agent TEXT NOT NULL DEFAULT ''`
        );
      }
      if (!existingCols.has('last_seen_at')) {
        await client.execute(
          `ALTER TABLE "__padron_app_sessions" ADD COLUMN last_seen_at INTEGER NOT NULL DEFAULT 0`
        );
      }
    } catch (migrateErr) {
      console.warn(
        '[Session Table Migration Warning]',
        migrateErr instanceof Error ? migrateErr.message : migrateErr
      );
    }
    await client.execute(`
      CREATE TABLE IF NOT EXISTS "__padron_app_settings" (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    await client.execute(`
      CREATE TABLE IF NOT EXISTS "__padron_query_logs" (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        username TEXT NOT NULL,
        query_type TEXT NOT NULL,
        query_target TEXT NOT NULL DEFAULT '',
        result_count INTEGER NOT NULL DEFAULT 0,
        ip_address TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        query_date TEXT NOT NULL
      )
    `);
    await client.execute(
      `CREATE INDEX IF NOT EXISTS "idx_padron_query_logs_date" ON "__padron_query_logs" (query_date)`
    );
    await client.execute(
      `CREATE INDEX IF NOT EXISTS "idx_padron_query_logs_ip" ON "__padron_query_logs" (ip_address)`
    );
  })();
  try {
    await appTablesInitPromise;
  } catch (err) {
    appTablesInitPromise = null;
    throw err;
  }
}

function mapUserRow(row: Record<string, unknown>): AppUserRecord {
  const role = normalizeRole(row.role);
  let parsedPerms: unknown = null;
  try {
    parsedPerms = JSON.parse(String(row.permissions_json ?? '{}'));
  } catch {
    parsedPerms = null;
  }
  return {
    id: String(row.id ?? ''),
    username: String(row.username ?? ''),
    fullName: String(row.full_name ?? ''),
    role,
    permissions: normalizePermissions(role, parsedPerms),
    active: Number(row.active ?? 0) === 1,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

let cachedSiteSettings: CacheEntry<SiteSettings> | null = null;

async function getStoredSiteSettings(client: Client, forceRefresh = false): Promise<SiteSettings> {
  if (!forceRefresh && cachedSiteSettings && cachedSiteSettings.expiresAt > Date.now()) {
    return cachedSiteSettings.value;
  }
  await ensureAppTables(client);
  const res = await client.execute({
    sql: `SELECT value_json FROM "__padron_app_settings" WHERE key = ? LIMIT 1`,
    args: ['site_config'],
  });
  let settings = { ...DEFAULT_SITE_SETTINGS };
  if (res.rows.length > 0) {
    try {
      const parsed = JSON.parse(String(res.rows[0].value_json ?? '{}'));
      settings = sanitizeSiteSettings(parsed);
    } catch {
      settings = { ...DEFAULT_SITE_SETTINGS };
    }
  }
  cachedSiteSettings = { value: settings, expiresAt: Date.now() + SCHEMA_CACHE_TTL_MS };
  return settings;
}

interface AuthenticatedRequest extends Request {
  authUser?: AppUserRecord;
  authTokenHash?: string;
}

async function resolveSessionUser(
  req: Request,
  client: Client
): Promise<{ user: AppUserRecord; tokenHash: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 256) return null;

  await ensureAppTables(client);
  const tokenHash = hashSessionToken(token);
  const nowMs = Date.now();
  const res = await client.execute({
    sql: `SELECT u.*, s.ip_address AS session_ip, s.last_seen_at AS session_last_seen FROM "__padron_app_sessions" s INNER JOIN "__padron_app_users" u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? LIMIT 1`,
    args: [tokenHash, nowMs],
  });
  if (res.rows.length === 0) return null;
  const row = res.rows[0] as Record<string, unknown>;
  const user = mapUserRow(row);
  if (!user.active) return null;

  const currentIp = extractClientIp(req);
  const sessionIp = String(row.session_ip ?? '');
  const sessionLastSeen = Number(row.session_last_seen ?? 0);
  if (sessionIp !== currentIp || sessionLastSeen === 0 || nowMs - sessionLastSeen > 15_000) {
    const ua = extractUserAgent(req);
    try {
      await client.execute({
        sql: `UPDATE "__padron_app_sessions" SET ip_address = ?, user_agent = ?, last_seen_at = ? WHERE token_hash = ?`,
        args: [currentIp, ua, nowMs, tokenHash],
      });
    } catch {
      // Non-critical session heartbeat failure
    }
  }

  return { user, tokenHash };
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const config = getTursoConfig();
  if (!config) {
    return res.status(503).json({
      configured: false,
      error: 'Turso no está configurado en el servidor.',
    });
  }
  try {
    const client = getTursoClient();
    const resolved = await resolveSessionUser(req, client);
    if (!resolved) {
      return res.status(401).json({
        error: 'Sesión requerida o expirada. Inicia sesión para continuar.',
      });
    }
    (req as AuthenticatedRequest).authUser = resolved.user;
    (req as AuthenticatedRequest).authTokenHash = resolved.tokenHash;
    return next();
  } catch (err) {
    return handleDbError(res, err);
  }
}

function requirePermission(permKey: keyof UserPermissions) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as AuthenticatedRequest).authUser;
    if (!user) {
      return res.status(401).json({ error: 'No autenticado.' });
    }
    if (user.role === 'admin' || user.permissions[permKey]) {
      return next();
    }
    return res.status(403).json({
      error: 'Tu rol o perfil no tiene permiso para ejecutar esta acción.',
    });
  };
}

function findColumnCI(columns: ColumnInfo[], targetUpper: string): ColumnInfo | null {
  return columns.find((col) => col.name.toUpperCase() === targetUpper) ?? null;
}

function findCedulaColumn(columns: ColumnInfo[]): ColumnInfo | null {
  const exact = findColumnCI(columns, 'N_CEDULA');
  if (exact) return exact;
  const fuzzy = columns.find((col) => col.name.toUpperCase().includes('CEDULA'));
  return fuzzy ?? null;
}

async function inspectTableColumns(client: Client, tableName: string): Promise<ColumnInfo[]> {
  const quoted = quoteIdent(tableName);
  const res = await client.execute(`PRAGMA table_info(${quoted})`);
  return res.rows
    .map((row) => ({
      cid: Number(row.cid ?? 0),
      name: String(row.name ?? ''),
      type: String(row.type ?? 'TEXT'),
      notnull: Number(row.notnull ?? 0) === 1,
      pk: Number(row.pk ?? 0) > 0,
    }))
    .filter((col) => isSafeIdentifier(col.name));
}

async function inspectTableIndexes(client: Client, tableName: string): Promise<IndexInfo[]> {
  const quoted = quoteIdent(tableName);
  const idxRes = await client.execute(`PRAGMA index_list(${quoted})`);
  const validRows = idxRes.rows.filter((row) => isSafeIdentifier(String(row.name ?? '')));

  const indexes = await Promise.all(
    validRows.map(async (row) => {
      const idxName = String(row.name ?? '');
      const colsRes = await client.execute(`PRAGMA index_info(${quoteIdent(idxName)})`);
      const cols = colsRes.rows
        .map((c) => String(c.name ?? ''))
        .filter((name) => name.length > 0);
      return {
        name: idxName,
        unique: Number(row.unique ?? 0) === 1,
        origin: String(row.origin ?? ''),
        columns: cols,
      };
    })
  );

  return indexes;
}

function findFirstMatchingColumn(
  columns: ColumnInfo[],
  candidatesUpper: string[],
  excludeName?: string
): ColumnInfo | null {
  for (const target of candidatesUpper) {
    const found = columns.find(
      (c) => c.name !== excludeName && c.name.toUpperCase() === target
    );
    if (found) return found;
  }
  return null;
}

function buildDistritosRelation(
  activeTable: string,
  activeColumns: ColumnInfo[],
  allTableNames: string[],
  columnsByTable: Map<string, ColumnInfo[]>
): DistritosRelationInfo | null {
  const lookupTable =
    allTableNames.find(
      (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '') === 'distritosparaguay'
    ) ??
    allTableNames.find((name) => name.toLowerCase().replace(/[^a-z0-9]/g, '') === 'distritos');
  if (!lookupTable || lookupTable === activeTable) {
    return null;
  }

  const srcDepart = findFirstMatchingColumn(activeColumns, [
    'DEPART',
    'COD_DEP',
    'COD_DEPART',
    'DEPTO',
    'DEPARTAMENTO',
  ]);
  const srcDistrito = findFirstMatchingColumn(activeColumns, [
    'DISTRITO',
    'COD_DIS',
    'COD_DISTRITO',
    'DIST',
  ]);
  if (!srcDepart || !srcDistrito) {
    return null;
  }

  const lookupCols = columnsByTable.get(lookupTable) ?? [];
  const lkpDepart = findFirstMatchingColumn(lookupCols, [
    'DEPART',
    'COD_DEP',
    'COD_DEPART',
    'DEPTO',
    'DEPARTAMENTO',
  ]);
  const lkpDistrito = findFirstMatchingColumn(lookupCols, [
    'DISTRITO',
    'COD_DIS',
    'COD_DISTRITO',
    'DIST',
  ]);
  if (!lkpDepart || !lkpDistrito) {
    return null;
  }

  let departDesCol =
    findFirstMatchingColumn(
      lookupCols,
      [
        'DEPART_DES',
        'DEPART_DESC',
        'DES_DEPART',
        'DEPARTAMENTO_DES',
        'DEPARTAMENTO',
        'NOM_DEP',
        'NOMBRE_DEP',
        'NOMBRE_DEPART',
        'DESCRIP_DEP',
      ],
      lkpDepart.name
    )?.name ?? null;

  if (!departDesCol) {
    departDesCol =
      lookupCols.find(
        (c) =>
          c.name !== lkpDepart.name &&
          c.name !== lkpDistrito.name &&
          /DEPART.*DES|DES.*DEPART|NOM.*DEP/i.test(c.name)
      )?.name ?? null;
  }

  let distritoDesCol =
    findFirstMatchingColumn(
      lookupCols,
      [
        'DISTRITO_DES',
        'DISTRITO_DESC',
        'DES_DISTRITO',
        'NOM_DIS',
        'NOMBRE_DIS',
        'NOMBRE_DISTRITO',
        'DESCRIP_DIS',
      ],
      lkpDistrito.name
    )?.name ?? null;

  if (!distritoDesCol) {
    distritoDesCol =
      lookupCols.find(
        (c) =>
          c.name !== lkpDepart.name &&
          c.name !== lkpDistrito.name &&
          c.name !== departDesCol &&
          /DISTR.*DES|DES.*DISTR|NOM.*DIST/i.test(c.name)
      )?.name ?? null;
  }

  if (!departDesCol && !distritoDesCol) {
    return null;
  }

  return {
    sourceTable: activeTable,
    sourceDepartCol: srcDepart.name,
    sourceDistritoCol: srcDistrito.name,
    lookupTable,
    lookupDepartCol: lkpDepart.name,
    lookupDistritoCol: lkpDistrito.name,
    departDesCol,
    distritoDesCol,
  };
}

function buildEffectiveColumns(
  baseColumns: ColumnInfo[],
  relation: DistritosRelationInfo | null
): ColumnInfo[] {
  if (!relation) return baseColumns;

  const existingUpper = new Set(baseColumns.map((c) => c.name.toUpperCase()));
  const result: ColumnInfo[] = [];

  for (const col of baseColumns) {
    result.push(col);
    if (
      col.name === relation.sourceDepartCol &&
      relation.departDesCol &&
      !existingUpper.has('DEPART_DES')
    ) {
      result.push({
        cid: -1,
        name: 'DEPART_DES',
        type: 'TEXT',
        notnull: false,
        pk: false,
        fromRelation: true,
      });
      existingUpper.add('DEPART_DES');
    }
    if (
      col.name === relation.sourceDistritoCol &&
      relation.distritoDesCol &&
      !existingUpper.has('DISTRITO_DES')
    ) {
      result.push({
        cid: -2,
        name: 'DISTRITO_DES',
        type: 'TEXT',
        notnull: false,
        pk: false,
        fromRelation: true,
      });
      existingUpper.add('DISTRITO_DES');
    }
  }

  return result;
}

async function discoverSchema(
  client: Client,
  requestedTable?: string,
  forceRefresh = false
): Promise<DiscoveredSchema> {
  const cacheKey = requestedTable || '__default__';
  if (!forceRefresh) {
    const cached = schemaCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
  } else {
    distritosMapsCache.clear();
    distritosCatalogCache.clear();
  }

  const config = getTursoConfig();
  const tablesRes = await client.execute(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_litestream_%' AND name NOT LIKE '__padron_app_%' ORDER BY name ASC`
  );

  const rawNames = tablesRes.rows
    .map((row) => String(row.name ?? ''))
    .filter((name) => isSafeIdentifier(name));

  if (rawNames.length === 0) {
    throw new Error('NO_TABLES_FOUND');
  }

  const columnsEntries = await Promise.all(
    rawNames.map(async (name) => {
      const cols = await inspectTableColumns(client, name);
      return [name, cols] as const;
    })
  );

  const columnsByTable = new Map<string, ColumnInfo[]>(columnsEntries);
  const summaries: TableSummary[] = rawNames.map((name) => {
    const cols = columnsByTable.get(name) ?? [];
    const cedulaInfo = findCedulaColumn(cols);
    return {
      name,
      hasCedulaColumn: cedulaInfo !== null,
      cedulaColumn: cedulaInfo?.name ?? null,
      columnCount: cols.length,
    };
  });

  let activeTable = '';
  if (requestedTable && rawNames.includes(requestedTable)) {
    activeTable = requestedTable;
  } else if (config?.defaultTable && rawNames.includes(config.defaultTable)) {
    activeTable = config.defaultTable;
  } else {
    const padronMatch = summaries.find((t) => {
      const norm = t.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return (norm === 'padron2026' || norm === 'padron') && t.hasCedulaColumn;
    });
    const withCedula = summaries.find((t) => t.hasCedulaColumn);
    activeTable = padronMatch?.name ?? withCedula?.name ?? rawNames[0];
  }

  const baseColumns = columnsByTable.get(activeTable) ?? [];
  const cedulaInfo = findCedulaColumn(baseColumns);
  const cedulaColumn = cedulaInfo?.name ?? null;
  const cedulaColumnType = cedulaInfo?.type ?? null;
  const indexes = await inspectTableIndexes(client, activeTable);

  const pkCoversCedula =
    cedulaColumn !== null && baseColumns.some((c) => c.name === cedulaColumn && c.pk);
  const idxCoversCedula =
    cedulaColumn !== null &&
    indexes.some((idx) => idx.columns.length > 0 && idx.columns[0] === cedulaColumn);

  const relation = buildDistritosRelation(activeTable, baseColumns, rawNames, columnsByTable);
  const columns = buildEffectiveColumns(baseColumns, relation);

  const result: DiscoveredSchema = {
    tables: summaries,
    activeTable,
    cedulaColumn,
    cedulaColumnType,
    baseColumns,
    columns,
    indexes,
    hasCedulaIndex: pkCoversCedula || idxCoversCedula,
    relation,
  };

  const expiresAt = Date.now() + SCHEMA_CACHE_TTL_MS;
  schemaCache.set(cacheKey, { value: result, expiresAt });
  schemaCache.set(activeTable, { value: result, expiresAt });

  return result;
}

function normalizeJoinCode(val: unknown): string {
  if (val === null || val === undefined) return '';
  const trimmed = String(val).trim();
  if (!trimmed) return '';
  const intMatch = trimmed.match(/^(\d+)(?:\.0+)?$/);
  if (intMatch) {
    return String(Number.parseInt(intMatch[1], 10));
  }
  return trimmed.toUpperCase();
}

interface DistritosCatalog {
  departamentos: { depart: string; departDes: string }[];
  distritos: {
    depart: string;
    distrito: string;
    departDes: string;
    distritoDes: string;
  }[];
}

const distritosCatalogCache = new Map<string, CacheEntry<DistritosCatalog>>();

async function getDistritosCatalog(
  client: Client,
  relation: DistritosRelationInfo,
  forceRefresh = false
): Promise<DistritosCatalog> {
  const key = relation.lookupTable;
  if (!forceRefresh) {
    const cached = distritosCatalogCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
  }

  const selectCols = [
    quoteIdent(relation.lookupDepartCol),
    quoteIdent(relation.lookupDistritoCol),
    relation.departDesCol ? quoteIdent(relation.departDesCol) : null,
    relation.distritoDesCol ? quoteIdent(relation.distritoDesCol) : null,
  ]
    .filter(Boolean)
    .join(', ');

  const res = await client.execute(
    `SELECT DISTINCT ${selectCols} FROM ${quoteIdent(relation.lookupTable)}`
  );

  const depMap = new Map<string, string>();
  const distritos: DistritosCatalog['distritos'] = [];
  const seenDistrito = new Set<string>();

  for (const row of res.rows) {
    const record = row as Record<string, unknown>;
    const depart = String(record[relation.lookupDepartCol] ?? '').trim();
    const distrito = String(record[relation.lookupDistritoCol] ?? '').trim();
    const departDes = relation.departDesCol
      ? String(record[relation.departDesCol] ?? depart).trim()
      : depart;
    const distritoDes = relation.distritoDesCol
      ? String(record[relation.distritoDesCol] ?? distrito).trim()
      : distrito;

    if (depart && !depMap.has(normalizeJoinCode(depart))) {
      depMap.set(normalizeJoinCode(depart), departDes);
    }

    const distKey = `${normalizeJoinCode(depart)}::${normalizeJoinCode(distrito)}`;
    if ((depart || distrito) && !seenDistrito.has(distKey)) {
      seenDistrito.add(distKey);
      distritos.push({ depart, distrito, departDes, distritoDes });
    }
  }

  const departamentos: DistritosCatalog['departamentos'] = [];
  const seenDep = new Set<string>();
  for (const d of distritos) {
    const norm = normalizeJoinCode(d.depart);
    if (d.depart && !seenDep.has(norm)) {
      seenDep.add(norm);
      departamentos.push({
        depart: d.depart,
        departDes: depMap.get(norm) ?? d.departDes,
      });
    }
  }

  departamentos.sort((a, b) => a.departDes.localeCompare(b.departDes, 'es'));
  distritos.sort((a, b) => a.distritoDes.localeCompare(b.distritoDes, 'es'));

  const catalog = { departamentos, distritos };
  distritosCatalogCache.set(key, { value: catalog, expiresAt: Date.now() + SCHEMA_CACHE_TTL_MS });
  return catalog;
}

interface DistritosLookupTables {
  pairMap: Map<string, DistritoEntry>;
  departOnlyMap: Map<string, string>;
}

const distritosMapsCache = new Map<string, CacheEntry<DistritosLookupTables>>();

async function getDistritosLookupTables(
  client: Client,
  relation: DistritosRelationInfo,
  forceRefresh = false
): Promise<DistritosLookupTables> {
  const key = relation.lookupTable;
  if (!forceRefresh) {
    const cached = distritosMapsCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
  }

  const selectCols = [
    quoteIdent(relation.lookupDepartCol),
    quoteIdent(relation.lookupDistritoCol),
    relation.departDesCol ? quoteIdent(relation.departDesCol) : null,
    relation.distritoDesCol ? quoteIdent(relation.distritoDesCol) : null,
  ]
    .filter(Boolean)
    .join(', ');

  const res = await client.execute(
    `SELECT ${selectCols} FROM ${quoteIdent(relation.lookupTable)}`
  );

  const pairMap = new Map<string, DistritoEntry>();
  const departOnlyMap = new Map<string, string>();

  for (const row of res.rows) {
    const record = row as Record<string, unknown>;
    const rawDep = String(record[relation.lookupDepartCol] ?? '').trim();
    const rawDis = String(record[relation.lookupDistritoCol] ?? '').trim();
    const normDep = normalizeJoinCode(rawDep);
    const normDis = normalizeJoinCode(rawDis);

    const departDes = relation.departDesCol
      ? record[relation.departDesCol] != null
        ? String(record[relation.departDesCol]).trim()
        : null
      : null;
    const distritoDes = relation.distritoDesCol
      ? record[relation.distritoDesCol] != null
        ? String(record[relation.distritoDesCol]).trim()
        : null
      : null;

    const entry: DistritoEntry = { departDes, distritoDes };
    const exactKey = `${rawDep}::${rawDis}`;
    if (!pairMap.has(exactKey)) {
      pairMap.set(exactKey, entry);
    }
    const normKey = `${normDep}::${normDis}`;
    if (!pairMap.has(normKey)) {
      pairMap.set(normKey, entry);
    }

    if (departDes) {
      if (rawDep && !departOnlyMap.has(rawDep)) departOnlyMap.set(rawDep, departDes);
      if (normDep && !departOnlyMap.has(normDep)) departOnlyMap.set(normDep, departDes);
    }
  }

  const value = { pairMap, departOnlyMap };
  distritosMapsCache.set(key, { value, expiresAt: Date.now() + SCHEMA_CACHE_TTL_MS });
  return value;
}

function buildSelectClause(schema: DiscoveredSchema): string {
  const rel = schema.relation;
  if (!rel) {
    return `SELECT p.* FROM ${quoteIdent(schema.activeTable)} p`;
  }

  const lkp = quoteIdent(rel.lookupTable);
  const lkpDep = quoteIdent(rel.lookupDepartCol);
  const lkpDis = quoteIdent(rel.lookupDistritoCol);
  const srcDep = quoteIdent(rel.sourceDepartCol);
  const srcDis = quoteIdent(rel.sourceDistritoCol);

  const departExpr = rel.departDesCol
    ? `COALESCE(d.${quoteIdent(rel.departDesCol)}, 'SIN DEPARTAMENTO') AS DEPARTAMENTO`
    : `'SIN DEPARTAMENTO' AS DEPARTAMENTO`;
  const distritoExpr = rel.distritoDesCol
    ? `COALESCE(d.${quoteIdent(rel.distritoDesCol)}, 'SIN DISTRITO') AS DISTRITO_NOMBRE`
    : `'SIN DISTRITO' AS DISTRITO_NOMBRE`;

  return `SELECT p.*, ${departExpr}, ${distritoExpr} FROM ${quoteIdent(schema.activeTable)} p LEFT JOIN ${lkp} d ON p.${srcDep} = d.${lkpDep} AND p.${srcDis} = d.${lkpDis}`;
}

async function formatAndEnrichRows(
  client: Client,
  rawRows: Record<string, unknown>[],
  schema: DiscoveredSchema
): Promise<Record<string, unknown>[]> {
  const rel = schema.relation;
  const normalized = rawRows.map((raw) => {
    const row = normalizeRow(raw, schema.columns);
    if (rel) {
      const rawDepName = raw.DEPARTAMENTO !== undefined && raw.DEPARTAMENTO !== null
        ? String(raw.DEPARTAMENTO).trim()
        : '';
      const rawDisName = raw.DISTRITO_NOMBRE !== undefined && raw.DISTRITO_NOMBRE !== null
        ? String(raw.DISTRITO_NOMBRE).trim()
        : '';

      if (rawDepName) {
        row.DEPARTAMENTO = rawDepName;
        row.DEPART_DES = rawDepName;
      }
      if (rawDisName) {
        row.DISTRITO_NOMBRE = rawDisName;
        row.DISTRITO_DES = rawDisName;
      }
    }
    return row;
  });

  if (!rel || normalized.length === 0) {
    return normalized;
  }

  const needsFallback = normalized.some(
    (row) =>
      (rel.departDesCol &&
        (!row.DEPART_DES || row.DEPART_DES === 'SIN DEPARTAMENTO')) ||
      (rel.distritoDesCol &&
        (!row.DISTRITO_DES || row.DISTRITO_DES === 'SIN DISTRITO'))
  );

  if (!needsFallback) {
    return normalized;
  }

  const { pairMap, departOnlyMap } = await getDistritosLookupTables(client, rel);
  return normalized.map((row) => {
    const rawDep = String(row[rel.sourceDepartCol] ?? '').trim();
    const rawDis = String(row[rel.sourceDistritoCol] ?? '').trim();
    const normDep = normalizeJoinCode(rawDep);
    const normDis = normalizeJoinCode(rawDis);

    const match =
      pairMap.get(`${rawDep}::${rawDis}`) ?? pairMap.get(`${normDep}::${normDis}`);
    const resolvedDep =
      match?.departDes ?? departOnlyMap.get(rawDep) ?? departOnlyMap.get(normDep) ?? null;
    const resolvedDis = match?.distritoDes ?? null;

    const finalDep =
      row.DEPART_DES && row.DEPART_DES !== 'SIN DEPARTAMENTO'
        ? String(row.DEPART_DES)
        : (resolvedDep ?? 'SIN DEPARTAMENTO');
    const finalDis =
      row.DISTRITO_DES && row.DISTRITO_DES !== 'SIN DISTRITO'
        ? String(row.DISTRITO_DES)
        : (resolvedDis ?? 'SIN DISTRITO');

    return {
      ...row,
      ...(rel.departDesCol ? { DEPART_DES: finalDep, DEPARTAMENTO: finalDep } : {}),
      ...(rel.distritoDesCol ? { DISTRITO_DES: finalDis, DISTRITO_NOMBRE: finalDis } : {}),
    };
  });
}

async function getCachedTableCount(
  client: Client,
  tableName: string,
  forceRefresh = false
): Promise<number> {
  if (!forceRefresh) {
    const cached = countCache.get(tableName);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
  }

  const countRes = await client.execute(`SELECT COUNT(*) AS total FROM ${quoteIdent(tableName)}`);
  const total = Number(countRes.rows[0]?.total ?? 0);
  countCache.set(tableName, { value: total, expiresAt: Date.now() + COUNT_CACHE_TTL_MS });
  return total;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function incrementLastChar(prefix: string): string | null {
  if (!prefix) return null;
  const lastCode = prefix.charCodeAt(prefix.length - 1);
  if (lastCode >= 0xffff) return null;
  return prefix.slice(0, -1) + String.fromCharCode(lastCode + 1);
}

function isIntegerColumnType(colType: string | null): boolean {
  if (!colType) return false;
  return colType.toUpperCase().includes('INT');
}

function buildExactValues(raw: string, colType: string | null): InValue[] {
  const values: InValue[] = [];
  if (/^\d+$/.test(raw)) {
    const num = Number(raw);
    if (Number.isSafeInteger(num)) {
      if (isIntegerColumnType(colType)) {
        values.push(num);
        if (raw.startsWith('0') && raw.length > 1) {
          values.push(raw);
        }
        return values;
      }
      values.push(raw);
      values.push(num);
      return values;
    }
  }
  values.push(raw);
  return values;
}

function normalizeRow(row: Record<string, unknown>, columns: ColumnInfo[]): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const col of columns) {
    const val = row[col.name];
    normalized[col.name] = typeof val === 'bigint' ? val.toString() : (val ?? null);
  }
  return normalized;
}

function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function handleDbError(res: Response, err: unknown) {
  const message = err instanceof Error ? err.message : 'Error desconocido al consultar Turso';
  if (message === 'TURSO_NOT_CONFIGURED') {
    return res.status(503).json({
      configured: false,
      error: 'Las variables TURSO_DATABASE_URL y TURSO_AUTH_TOKEN no están configuradas en el servidor.',
    });
  }
  if (message === 'NO_TABLES_FOUND') {
    return res.status(404).json({
      configured: true,
      error: 'No se encontraron tablas de usuario en la base de datos de Turso.',
    });
  }
  console.error('[Turso Error]', message);
  return res.status(500).json({
    configured: true,
    error: 'No se pudo completar la consulta en Turso. Verifica la conexión y la estructura de la tabla.',
    detail: message,
  });
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/favicon', async (req: Request, res: Response) => {
    const cacheHeader = req.query.v
      ? 'public, max-age=300, must-revalidate'
      : 'no-store, must-revalidate';

    const serveLocalAsset = async (assetPath: string): Promise<boolean> => {
      const cleanRel = assetPath.replace(/^\/+/, '');
      const candidates = [
        path.resolve(__dirname, 'public', cleanRel),
        path.resolve(__dirname, 'dist', cleanRel),
        path.resolve(process.cwd(), 'public', cleanRel),
        path.resolve(process.cwd(), 'dist', cleanRel),
      ];
      for (const candidate of candidates) {
        try {
          const data = await fs.readFile(candidate);
          const ext = path.extname(candidate).toLowerCase();
          const mimeType =
            ext === '.png'
              ? 'image/png'
              : ext === '.webp'
                ? 'image/webp'
                : ext === '.ico'
                  ? 'image/x-icon'
                  : 'image/jpeg';
          res.setHeader('Content-Type', mimeType);
          res.setHeader('Cache-Control', cacheHeader);
          res.send(data);
          return true;
        } catch {
          // Try next path
        }
      }
      return false;
    };

    try {
      const config = getTursoConfig();
      const settings = config
        ? await getStoredSiteSettings(getTursoClient(), Boolean(process.env.VERCEL))
        : DEFAULT_SITE_SETTINGS;
      const source = settings.faviconImageUrl || DEFAULT_SITE_SETTINGS.faviconImageUrl;

      const dataUriMatch = source.match(
        /^data:(image\/(?:png|jpeg|jpg|webp|x-icon|vnd\.microsoft\.icon));base64,([A-Za-z0-9+/=]+)$/i
      );
      if (dataUriMatch) {
        const mimeType =
          dataUriMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataUriMatch[1];
        const buffer = Buffer.from(dataUriMatch[2], 'base64');
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Cache-Control', cacheHeader);
        return res.send(buffer);
      }

      if (source.startsWith('/assets/')) {
        const served = await serveLocalAsset(source);
        if (served) return;
      }

      res.setHeader('Cache-Control', cacheHeader);
      return res.redirect(source);
    } catch {
      const servedDefault = await serveLocalAsset(DEFAULT_SITE_SETTINGS.faviconImageUrl);
      if (servedDefault) return;
      return res.redirect(DEFAULT_SITE_SETTINGS.faviconImageUrl);
    }
  });

  app.get('/api/auth/state', async (req: Request, res: Response) => {
    const config = getTursoConfig();
    if (!config) {
      return res.json({
        configured: false,
        needsSetup: false,
        authenticated: false,
        user: null,
        settings: DEFAULT_SITE_SETTINGS,
      });
    }
    try {
      const client = getTursoClient();
      await ensureAppTables(client);
      const [countRes, settings, resolved] = await Promise.all([
        client.execute(`SELECT COUNT(*) AS cnt FROM "__padron_app_users"`),
        getStoredSiteSettings(client),
        resolveSessionUser(req, client),
      ]);
      const userCount = Number(countRes.rows[0]?.cnt ?? 0);
      return res.json({
        configured: true,
        needsSetup: userCount === 0,
        authenticated: Boolean(resolved),
        user: resolved?.user ?? null,
        settings,
      });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.post('/api/auth/setup', async (req: Request, res: Response) => {
    const config = getTursoConfig();
    if (!config) {
      return res.status(503).json({ error: 'Turso no está configurado en el servidor.' });
    }

    const usernameRaw = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const fullNameRaw = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!/^[a-z0-9_.-]{3,32}$/.test(usernameRaw)) {
      return res.status(400).json({
        error: 'El usuario debe tener entre 3 y 32 caracteres (letras, números, punto o guion).',
      });
    }
    if (fullNameRaw.length < 2 || fullNameRaw.length > 80) {
      return res.status(400).json({ error: 'Ingresa un nombre completo válido.' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({
        error: 'La contraseña inicial del administrador debe tener al menos 8 caracteres.',
      });
    }

    try {
      const client = getTursoClient();
      await ensureAppTables(client);
      const countRes = await client.execute(`SELECT COUNT(*) AS cnt FROM "__padron_app_users"`);
      if (Number(countRes.rows[0]?.cnt ?? 0) > 0) {
        return res.status(409).json({
          error: 'El sistema ya cuenta con un administrador configurado. Inicia sesión.',
        });
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const passwordHash = await hashPassword(password);
      const permissionsJson = JSON.stringify(ROLE_PRESETS.admin);

      await client.execute({
        sql: `INSERT INTO "__padron_app_users" (id, username, full_name, password_hash, role, permissions_json, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        args: [id, usernameRaw, fullNameRaw, passwordHash, 'admin', permissionsJson, now, now],
      });

      const token = generateSessionToken();
      const nowMs = Date.now();
      await client.execute({
        sql: `INSERT INTO "__padron_app_sessions" (token_hash, user_id, expires_at, created_at, ip_address, user_agent, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [
          hashSessionToken(token),
          id,
          nowMs + SESSION_TTL_MS,
          now,
          extractClientIp(req),
          extractUserAgent(req),
          nowMs,
        ],
      });

      const settings = await getStoredSiteSettings(client);
      return res.status(201).json({
        token,
        user: {
          id,
          username: usernameRaw,
          fullName: fullNameRaw,
          role: 'admin' as UserRole,
          permissions: ROLE_PRESETS.admin,
          active: true,
          createdAt: now,
          updatedAt: now,
        },
        settings,
      });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const config = getTursoConfig();
    if (!config) {
      return res.status(503).json({ error: 'Turso no está configurado en el servidor.' });
    }
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password) {
      return res.status(400).json({ error: 'Ingresa usuario y contraseña.' });
    }

    try {
      const client = getTursoClient();
      await ensureAppTables(client);
      await client.execute({
        sql: `DELETE FROM "__padron_app_sessions" WHERE expires_at <= ?`,
        args: [Date.now()],
      });

      const userRes = await client.execute({
        sql: `SELECT * FROM "__padron_app_users" WHERE username = ? LIMIT 1`,
        args: [username],
      });
      if (userRes.rows.length === 0) {
        return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
      }
      const rawRow = userRes.rows[0] as Record<string, unknown>;
      const valid = await verifyPassword(password, String(rawRow.password_hash ?? ''));
      if (!valid) {
        return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
      }
      const user = mapUserRow(rawRow);
      if (!user.active) {
        return res.status(403).json({
          error: 'Tu cuenta se encuentra desactivada. Contacta al administrador.',
        });
      }

      const token = generateSessionToken();
      const now = new Date().toISOString();
      const nowMs = Date.now();
      await client.execute({
        sql: `INSERT INTO "__padron_app_sessions" (token_hash, user_id, expires_at, created_at, ip_address, user_agent, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [
          hashSessionToken(token),
          user.id,
          nowMs + SESSION_TTL_MS,
          now,
          extractClientIp(req),
          extractUserAgent(req),
          nowMs,
        ],
      });
      const settings = await getStoredSiteSettings(client);
      return res.json({ token, user, settings });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.post('/api/auth/logout', requireAuth, async (req: Request, res: Response) => {
    try {
      const client = getTursoClient();
      const tokenHash = (req as AuthenticatedRequest).authTokenHash;
      if (tokenHash) {
        await client.execute({
          sql: `DELETE FROM "__padron_app_sessions" WHERE token_hash = ?`,
          args: [tokenHash],
        });
      }
      return res.json({ ok: true });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.get(
    '/api/admin/users',
    requireAuth,
    requirePermission('canManageUsers'),
    async (_req: Request, res: Response) => {
      try {
        const client = getTursoClient();
        await ensureAppTables(client);
        const rowsRes = await client.execute(
          `SELECT id, username, full_name, role, permissions_json, active, created_at, updated_at FROM "__padron_app_users" ORDER BY created_at ASC`
        );
        const users = rowsRes.rows.map((r) => mapUserRow(r as Record<string, unknown>));
        return res.json({ users });
      } catch (err) {
        return handleDbError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/users',
    requireAuth,
    requirePermission('canManageUsers'),
    async (req: Request, res: Response) => {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const role = normalizeRole(req.body?.role);
      const active = typeof req.body?.active === 'boolean' ? req.body.active : true;
      const permissions = normalizePermissions(role, req.body?.permissions);

      if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
        return res.status(400).json({
          error: 'El usuario debe tener entre 3 y 32 caracteres (letras, números, punto o guion).',
        });
      }
      if (fullName.length < 2 || fullName.length > 80) {
        return res.status(400).json({ error: 'Ingresa un nombre completo válido.' });
      }
      if (password.length < 6 || password.length > 128) {
        return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
      }

      try {
        const client = getTursoClient();
        await ensureAppTables(client);
        const existing = await client.execute({
          sql: `SELECT id FROM "__padron_app_users" WHERE username = ? LIMIT 1`,
          args: [username],
        });
        if (existing.rows.length > 0) {
          return res.status(409).json({ error: `El usuario "${username}" ya existe.` });
        }

        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        const passwordHash = await hashPassword(password);

        await client.execute({
          sql: `INSERT INTO "__padron_app_users" (id, username, full_name, password_hash, role, permissions_json, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            id,
            username,
            fullName,
            passwordHash,
            role,
            JSON.stringify(permissions),
            active ? 1 : 0,
            now,
            now,
          ],
        });

        return res.status(201).json({
          user: {
            id,
            username,
            fullName,
            role,
            permissions,
            active,
            createdAt: now,
            updatedAt: now,
          },
        });
      } catch (err) {
        return handleDbError(res, err);
      }
    }
  );

  app.put(
    '/api/admin/users/:id',
    requireAuth,
    requirePermission('canManageUsers'),
    async (req: Request, res: Response) => {
      const targetId = String(req.params.id ?? '').trim();
      const actor = (req as AuthenticatedRequest).authUser!;
      if (!targetId) {
        return res.status(400).json({ error: 'ID de usuario inválido.' });
      }

      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const role = normalizeRole(req.body?.role);
      const active = typeof req.body?.active === 'boolean' ? req.body.active : true;
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const permissions = normalizePermissions(role, req.body?.permissions);

      if (fullName.length < 2 || fullName.length > 80) {
        return res.status(400).json({ error: 'Ingresa un nombre completo válido.' });
      }
      if (password.length > 0 && (password.length < 6 || password.length > 128)) {
        return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
      }

      try {
        const client = getTursoClient();
        await ensureAppTables(client);
        const targetRes = await client.execute({
          sql: `SELECT * FROM "__padron_app_users" WHERE id = ? LIMIT 1`,
          args: [targetId],
        });
        if (targetRes.rows.length === 0) {
          return res.status(404).json({ error: 'Usuario no encontrado.' });
        }
        const existingUser = mapUserRow(targetRes.rows[0] as Record<string, unknown>);

        if (existingUser.role === 'admin' && (role !== 'admin' || !active)) {
          const adminCountRes = await client.execute(
            `SELECT COUNT(*) AS cnt FROM "__padron_app_users" WHERE role = 'admin' AND active = 1`
          );
          if (Number(adminCountRes.rows[0]?.cnt ?? 0) <= 1) {
            return res.status(400).json({
              error: 'Debe permanecer al menos un administrador activo en el sistema.',
            });
          }
        }
        if (actor.id === targetId && !active) {
          return res.status(400).json({ error: 'No puedes desactivar tu propia cuenta activa.' });
        }

        const now = new Date().toISOString();
        if (password.length > 0) {
          const passwordHash = await hashPassword(password);
          await client.execute({
            sql: `UPDATE "__padron_app_users" SET full_name = ?, role = ?, permissions_json = ?, active = ?, password_hash = ?, updated_at = ? WHERE id = ?`,
            args: [
              fullName,
              role,
              JSON.stringify(permissions),
              active ? 1 : 0,
              passwordHash,
              now,
              targetId,
            ],
          });
        } else {
          await client.execute({
            sql: `UPDATE "__padron_app_users" SET full_name = ?, role = ?, permissions_json = ?, active = ?, updated_at = ? WHERE id = ?`,
            args: [fullName, role, JSON.stringify(permissions), active ? 1 : 0, now, targetId],
          });
        }

        if (!active) {
          await client.execute({
            sql: `DELETE FROM "__padron_app_sessions" WHERE user_id = ?`,
            args: [targetId],
          });
        }

        return res.json({
          user: {
            ...existingUser,
            fullName,
            role,
            permissions,
            active,
            updatedAt: now,
          },
        });
      } catch (err) {
        return handleDbError(res, err);
      }
    }
  );

  app.delete(
    '/api/admin/users/:id',
    requireAuth,
    requirePermission('canManageUsers'),
    async (req: Request, res: Response) => {
      const targetId = String(req.params.id ?? '').trim();
      const actor = (req as AuthenticatedRequest).authUser!;
      if (!targetId) {
        return res.status(400).json({ error: 'ID de usuario inválido.' });
      }
      if (actor.id === targetId) {
        return res.status(400).json({ error: 'No puedes eliminar tu propia cuenta en sesión.' });
      }

      try {
        const client = getTursoClient();
        await ensureAppTables(client);
        const targetRes = await client.execute({
          sql: `SELECT * FROM "__padron_app_users" WHERE id = ? LIMIT 1`,
          args: [targetId],
        });
        if (targetRes.rows.length === 0) {
          return res.status(404).json({ error: 'Usuario no encontrado.' });
        }
        const targetUser = mapUserRow(targetRes.rows[0] as Record<string, unknown>);
        if (targetUser.role === 'admin' && targetUser.active) {
          const adminCountRes = await client.execute(
            `SELECT COUNT(*) AS cnt FROM "__padron_app_users" WHERE role = 'admin' AND active = 1`
          );
          if (Number(adminCountRes.rows[0]?.cnt ?? 0) <= 1) {
            return res.status(400).json({
              error: 'No se puede eliminar al último administrador activo.',
            });
          }
        }

        await client.execute({
          sql: `DELETE FROM "__padron_app_sessions" WHERE user_id = ?`,
          args: [targetId],
        });
        await client.execute({
          sql: `DELETE FROM "__padron_app_users" WHERE id = ?`,
          args: [targetId],
        });
        return res.json({ ok: true });
      } catch (err) {
        return handleDbError(res, err);
      }
    }
  );

  app.get('/api/admin/settings', requireAuth, async (_req: Request, res: Response) => {
    try {
      const client = getTursoClient();
      const settings = await getStoredSiteSettings(client);
      return res.json({ settings });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.put(
    '/api/admin/settings',
    requireAuth,
    requirePermission('canCustomizeSite'),
    async (req: Request, res: Response) => {
      try {
        const client = getTursoClient();
        await ensureAppTables(client);
        const settings = sanitizeSiteSettings(req.body?.settings ?? req.body);
        const now = new Date().toISOString();
        await client.execute({
          sql: `INSERT INTO "__padron_app_settings" (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
          args: ['site_config', JSON.stringify(settings), now],
        });
        cachedSiteSettings = { value: settings, expiresAt: Date.now() + SCHEMA_CACHE_TTL_MS };
        return res.json({ settings });
      } catch (err) {
        return handleDbError(res, err);
      }
    }
  );

  app.get('/api/admin/analytics', requireAuth, async (req: Request, res: Response) => {
    const actor = (req as AuthenticatedRequest).authUser;
    if (
      !actor ||
      (actor.role !== 'admin' &&
        !actor.permissions.canManageUsers &&
        !actor.permissions.canCustomizeSite)
    ) {
      return res.status(403).json({
        error: 'No tienes permisos para acceder al tablero de analíticas.',
      });
    }

    const daysParam = Number.parseInt(String(req.query.days ?? '14'), 10);
    const days = daysParam === 7 || daysParam === 30 ? daysParam : 14;

    try {
      const client = getTursoClient();
      await ensureAppTables(client);

      const nowMs = Date.now();
      const todayDate = getParaguayDateString(new Date(nowMs));
      const dateList: string[] = [];
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(nowMs - i * 24 * 60 * 60 * 1000);
        dateList.push(getParaguayDateString(d));
      }
      const startDate = dateList[0];

      const [byDateRes, sessionsRes, ipStatsRes] = await Promise.all([
        client.execute({
          sql: `SELECT query_date, query_type, COUNT(*) AS cnt FROM "__padron_query_logs" WHERE query_date >= ? GROUP BY query_date, query_type ORDER BY query_date ASC`,
          args: [startDate],
        }),
        client.execute({
          sql: `SELECT s.ip_address, s.user_agent, s.last_seen_at, s.created_at, u.username, u.full_name, u.role FROM "__padron_app_sessions" s INNER JOIN "__padron_app_users" u ON u.id = s.user_id WHERE s.expires_at > ? ORDER BY s.last_seen_at DESC, s.created_at DESC LIMIT 100`,
          args: [nowMs],
        }),
        client.execute({
          sql: `SELECT ip_address, COUNT(*) AS cnt, MAX(created_at) AS last_query_at FROM "__padron_query_logs" WHERE query_date >= ? GROUP BY ip_address ORDER BY cnt DESC LIMIT 30`,
          args: [startDate],
        }),
      ]);

      const dateMap = new Map<
        string,
        {
          date: string;
          label: string;
          total: number;
          lookup: number;
          explorer: number;
          batch: number;
          export: number;
        }
      >();
      for (const dateStr of dateList) {
        dateMap.set(dateStr, {
          date: dateStr,
          label: formatDateShortEsPy(dateStr),
          total: 0,
          lookup: 0,
          explorer: 0,
          batch: 0,
          export: 0,
        });
      }

      let totalQueries = 0;
      for (const row of byDateRes.rows) {
        const qDate = String(row.query_date ?? '');
        const qType = String(row.query_type ?? 'lookup');
        const cnt = Number(row.cnt ?? 0);
        const bucket = dateMap.get(qDate);
        if (!bucket) continue;
        bucket.total += cnt;
        totalQueries += cnt;
        if (qType === 'lookup') bucket.lookup += cnt;
        else if (qType === 'explorer') bucket.explorer += cnt;
        else if (qType === 'batch') bucket.batch += cnt;
        else if (qType === 'export') bucket.export += cnt;
      }

      const queriesByDate = Array.from(dateMap.values());
      const todayQueries = dateMap.get(todayDate)?.total ?? 0;

      const activeSessions = sessionsRes.rows.map((row) => {
        const ipRaw = String(row.ip_address ?? '').trim();
        const lastSeenNum = Number(row.last_seen_at ?? 0);
        const lastSeenIso =
          lastSeenNum > 0 ? new Date(lastSeenNum).toISOString() : String(row.created_at ?? '');
        return {
          ip: ipRaw || 'desconocida',
          username: String(row.username ?? ''),
          fullName: String(row.full_name ?? ''),
          role: String(row.role ?? ''),
          userAgent: String(row.user_agent ?? ''),
          lastSeenAt: lastSeenIso,
        };
      });

      const ipMerged = new Map<
        string,
        {
          ip: string;
          queries: number;
          activeSessions: number;
          lastActivityAt: string;
        }
      >();

      for (const session of activeSessions) {
        const existing = ipMerged.get(session.ip);
        if (existing) {
          existing.activeSessions += 1;
          if (session.lastSeenAt > existing.lastActivityAt) {
            existing.lastActivityAt = session.lastSeenAt;
          }
        } else {
          ipMerged.set(session.ip, {
            ip: session.ip,
            queries: 0,
            activeSessions: 1,
            lastActivityAt: session.lastSeenAt,
          });
        }
      }

      for (const row of ipStatsRes.rows) {
        const ip = String(row.ip_address ?? '').trim() || 'desconocida';
        const cnt = Number(row.cnt ?? 0);
        const lastQueryAt = String(row.last_query_at ?? '');
        const existing = ipMerged.get(ip);
        if (existing) {
          existing.queries += cnt;
          if (lastQueryAt > existing.lastActivityAt) {
            existing.lastActivityAt = lastQueryAt;
          }
        } else {
          ipMerged.set(ip, {
            ip,
            queries: cnt,
            activeSessions: 0,
            lastActivityAt: lastQueryAt,
          });
        }
      }

      const ipActivity = Array.from(ipMerged.values())
        .sort((a, b) => b.queries + b.activeSessions * 10 - (a.queries + a.activeSessions * 10))
        .slice(0, 15);

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      return res.json({
        days,
        summary: {
          totalQueries,
          todayQueries,
          activeConnectionsCount: activeSessions.length,
          uniqueIpsCount: ipMerged.size,
        },
        queriesByDate,
        ipActivity,
        activeSessions,
      });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.get('/api/padron/status', requireAuth, async (req: Request, res: Response) => {
    const config = getTursoConfig();
    if (!config) {
      return res.json({
        configured: false,
        connected: false,
        requiredEnv: ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN'],
        optionalEnv: ['TURSO_TABLE_NAME'],
      });
    }

    const requestedTable = typeof req.query.table === 'string' ? req.query.table.trim() : undefined;
    const forceRefresh = req.query.refresh === '1';

    try {
      const client = getTursoClient();
      const schema = await discoverSchema(client, requestedTable, forceRefresh);
      const cachedTotal = countCache.get(schema.activeTable);
      return res.json({
        configured: true,
        connected: true,
        tables: schema.tables,
        activeTable: schema.activeTable,
        cedulaColumn: schema.cedulaColumn,
        columns: schema.columns,
        indexes: schema.indexes,
        hasCedulaIndex: schema.hasCedulaIndex,
        relation: schema.relation,
        totalRows:
          cachedTotal && cachedTotal.expiresAt > Date.now() ? cachedTotal.value : undefined,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error de conexión';
      if (message === 'NO_TABLES_FOUND') {
        return res.json({
          configured: true,
          connected: true,
          tables: [],
          activeTable: null,
          cedulaColumn: null,
          columns: [],
          indexes: [],
          hasCedulaIndex: false,
          relation: null,
          totalRows: 0,
          warning: 'Conexión exitosa, pero la base de datos no contiene tablas todavía.',
        });
      }
      return res.status(500).json({
        configured: true,
        connected: false,
        error: message,
      });
    }
  });

  app.get('/api/padron/count', requireAuth, async (req: Request, res: Response) => {
    const requestedTable = typeof req.query.table === 'string' ? req.query.table.trim() : undefined;
    const forceRefresh = req.query.refresh === '1';

    try {
      const client = getTursoClient();
      const schema = await discoverSchema(client, requestedTable);
      const totalRows = await getCachedTableCount(client, schema.activeTable, forceRefresh);
      return res.json({ table: schema.activeTable, totalRows });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.post(
    '/api/padron/ensure-index',
    requireAuth,
    requirePermission('canSchema'),
    async (req: Request, res: Response) => {
    const requestedTable = typeof req.body?.table === 'string' ? req.body.table.trim() : undefined;

    try {
      const client = getTursoClient();
      const schema = await discoverSchema(client, requestedTable);
      if (!schema.cedulaColumn) {
        return res.status(400).json({
          error: `La tabla "${schema.activeTable}" no contiene una columna N_CEDULA.`,
        });
      }

      const indexName = `idx_${schema.activeTable}_${schema.cedulaColumn}`.slice(0, 63);
      if (!isSafeIdentifier(indexName)) {
        return res.status(400).json({ error: 'Nombre de índice inválido.' });
      }

      const start = performance.now();
      await client.execute(
        `CREATE INDEX IF NOT EXISTS ${quoteIdent(indexName)} ON ${quoteIdent(schema.activeTable)} (${quoteIdent(schema.cedulaColumn)})`
      );

      if (schema.relation) {
        const rel = schema.relation;
        const relIdxName = `idx_${rel.lookupTable}_${rel.lookupDepartCol}_${rel.lookupDistritoCol}`.slice(
          0,
          63
        );
        if (isSafeIdentifier(relIdxName)) {
          await client.execute(
            `CREATE INDEX IF NOT EXISTS ${quoteIdent(relIdxName)} ON ${quoteIdent(rel.lookupTable)} (${quoteIdent(rel.lookupDepartCol)}, ${quoteIdent(rel.lookupDistritoCol)})`
          );
        }
      }

      const elapsedMs = Math.round((performance.now() - start) * 100) / 100;
      const updated = await discoverSchema(client, schema.activeTable, true);

      return res.json({
        ok: true,
        indexName,
        elapsedMs,
        schema: updated,
      });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.get('/api/padron/distritos', requireAuth, async (req: Request, res: Response) => {
    const requestedTable = typeof req.query.table === 'string' ? req.query.table.trim() : undefined;
    try {
      const client = getTursoClient();
      const schema = await discoverSchema(client, requestedTable);
      if (!schema.relation) {
        return res.json({
          available: false,
          departamentos: [],
          distritos: [],
        });
      }
      const catalog = await getDistritosCatalog(client, schema.relation);
      return res.json({
        available: true,
        ...catalog,
      });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.get(
    '/api/padron/lookup',
    requireAuth,
    requirePermission('canLookup'),
    async (req: Request, res: Response) => {
      const rawCedula = typeof req.query.cedula === 'string' ? req.query.cedula.trim() : '';
      const requestedTable = typeof req.query.table === 'string' ? req.query.table.trim() : undefined;
      const mode = 'exact';

      if (!rawCedula || rawCedula.length > 64) {
        return res.status(400).json({
          error: 'Ingresa un número de N_CEDULA válido para consultar.',
        });
      }

    try {
      const client = getTursoClient();
      const schema = await discoverSchema(client, requestedTable);

      if (!schema.cedulaColumn) {
        return res.status(400).json({
          error: `La tabla "${schema.activeTable}" no posee el campo índice N_CEDULA.`,
        });
      }

      const selectFrom = buildSelectClause(schema);
      const cIdent = `p.${quoteIdent(schema.cedulaColumn)}`;
      const start = performance.now();

      const whereParts: string[] = [];
      const whereArgs: InValue[] = [];

      const candidates = new Set<InValue>(
        buildExactValues(rawCedula, schema.cedulaColumnType)
      );
      const compact = rawCedula.replace(/[-\s]/g, '');
      if (compact.length > 0 && compact !== rawCedula) {
        for (const v of buildExactValues(compact, schema.cedulaColumnType)) {
          candidates.add(v);
        }
      }

      const args = Array.from(candidates);
      if (args.length === 1) {
        whereParts.push(`${cIdent} = ?`);
      } else {
        whereParts.push(`${cIdent} IN (${args.map(() => '?').join(', ')})`);
      }
      whereArgs.push(...args);

      const whereSql = `WHERE ${whereParts.join(' AND ')}`;

      const resQuery = await client.execute({
        sql: `${selectFrom} ${whereSql} LIMIT 25`,
        args: whereArgs,
      });

      const items = await formatAndEnrichRows(
        client,
        resQuery.rows as Record<string, unknown>[],
        schema
      );
      const queryTimeMs = Math.round((performance.now() - start) * 100) / 100;

      await recordQueryLog(
        client,
        req,
        (req as AuthenticatedRequest).authUser,
        'lookup',
        rawCedula,
        items.length
      );

      return res.json({
        items,
        count: items.length,
        queryTimeMs,
        table: schema.activeTable,
        cedulaColumn: schema.cedulaColumn,
        columns: schema.columns,
        hasCedulaIndex: schema.hasCedulaIndex,
        relation: schema.relation,
        mode,
      });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.get(
    '/api/padron/list',
    requireAuth,
    requirePermission('canExplorer'),
    async (req: Request, res: Response) => {
    const requestedTable = typeof req.query.table === 'string' ? req.query.table.trim() : undefined;
    const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const searchColReq = typeof req.query.searchCol === 'string' ? req.query.searchCol.trim() : '';
    const pageRaw = Number.parseInt(String(req.query.page ?? '1'), 10);
    const pageSizeRaw = Number.parseInt(String(req.query.pageSize ?? '25'), 10);
    const sortDir = req.query.sortDir === 'DESC' ? 'DESC' : 'ASC';

    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
    const pageSize = Number.isFinite(pageSizeRaw)
      ? Math.min(Math.max(pageSizeRaw, 10), 100)
      : 25;
    const offset = (page - 1) * pageSize;

    try {
      const client = getTursoClient();
      const schema = await discoverSchema(client, requestedTable);
      const tIdent = quoteIdent(schema.activeTable);
      const orderCol = schema.cedulaColumn ?? schema.baseColumns[0]?.name;

      if (!orderCol) {
        return res.json({
          items: [],
          total: 0,
          page,
          pageSize,
          totalPages: 0,
          columns: [],
          table: schema.activeTable,
          cedulaColumn: null,
          relation: schema.relation,
          queryTimeMs: 0,
        });
      }

      const allowedSearchCol =
        searchColReq && schema.columns.some((c) => c.name === searchColReq)
          ? searchColReq
          : orderCol;

      let whereClause = '';
      const args: InValue[] = [];

      if (search.length > 0) {
        const rel = schema.relation;
        const isRelDepartDes = rel && allowedSearchCol === 'DEPART_DES' && rel.departDesCol;
        const isRelDistritoDes = rel && allowedSearchCol === 'DISTRITO_DES' && rel.distritoDesCol;

        if (isRelDepartDes || isRelDistritoDes) {
          const targetLkpCol = isRelDepartDes ? rel.departDesCol! : rel.distritoDesCol!;
          whereClause = `WHERE EXISTS (
            SELECT 1 FROM ${quoteIdent(rel.lookupTable)} d_sub
            WHERE d_sub.${quoteIdent(rel.lookupDepartCol)} = p.${quoteIdent(rel.sourceDepartCol)}
              AND d_sub.${quoteIdent(rel.lookupDistritoCol)} = p.${quoteIdent(rel.sourceDistritoCol)}
              AND d_sub.${quoteIdent(targetLkpCol)} LIKE ? ESCAPE '\\'
          )`;
          args.push(`%${escapeLike(search)}%`);
        } else {
          const sIdent = `p.${quoteIdent(allowedSearchCol)}`;
          const isCedulaSearch = allowedSearchCol === schema.cedulaColumn;
          const upperBound = isCedulaSearch ? incrementLastChar(search) : null;

          if (isCedulaSearch && !isIntegerColumnType(schema.cedulaColumnType) && upperBound) {
            whereClause = `WHERE ${sIdent} >= ? AND ${sIdent} < ?`;
            args.push(search, upperBound);
          } else if (isCedulaSearch) {
            whereClause = `WHERE ${sIdent} LIKE ? ESCAPE '\\'`;
            args.push(`${escapeLike(search)}%`);
          } else {
            whereClause = `WHERE ${sIdent} LIKE ? ESCAPE '\\'`;
            args.push(`%${escapeLike(search)}%`);
          }
        }
      }

      const start = performance.now();
      const totalPromise =
        whereClause === ''
          ? getCachedTableCount(client, schema.activeTable)
          : client
              .execute({
                sql: `SELECT COUNT(*) AS total FROM ${tIdent} AS p ${whereClause}`,
                args,
              })
              .then((r) => Number(r.rows[0]?.total ?? 0));

      const selectFrom = buildSelectClause(schema);
      const listPromise = client.execute({
        sql: `${selectFrom} ${whereClause} ORDER BY p.${quoteIdent(orderCol)} ${sortDir} LIMIT ? OFFSET ?`,
        args: [...args, pageSize, offset],
      });

      const [total, listRes] = await Promise.all([totalPromise, listPromise]);
      const items = await formatAndEnrichRows(
        client,
        listRes.rows as Record<string, unknown>[],
        schema
      );
      const queryTimeMs = Math.round((performance.now() - start) * 100) / 100;

      if (search.length > 0 || page === 1) {
        await recordQueryLog(
          client,
          req,
          (req as AuthenticatedRequest).authUser,
          'explorer',
          search || `page:${page}`,
          items.length
        );
      }

      return res.json({
        items,
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
        columns: schema.columns,
        table: schema.activeTable,
        cedulaColumn: schema.cedulaColumn,
        relation: schema.relation,
        searchCol: allowedSearchCol,
        queryTimeMs,
      });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.post(
    '/api/padron/batch',
    requireAuth,
    requirePermission('canBatch'),
    async (req: Request, res: Response) => {
    const rawList = Array.isArray(req.body?.cedulas) ? req.body.cedulas : [];
    const requestedTable = typeof req.body?.table === 'string' ? req.body.table.trim() : undefined;

    const cleaned: string[] = [];
    const seen = new Set<string>();
    for (const item of rawList) {
      if (typeof item !== 'string' && typeof item !== 'number') continue;
      const val = String(item).trim();
      if (!val || val.length > 64 || seen.has(val)) continue;
      seen.add(val);
      cleaned.push(val);
      if (cleaned.length >= 200) break;
    }

    if (cleaned.length === 0) {
      return res.status(400).json({
        error: 'Proporciona al menos una cédula válida para la verificación por lote (máximo 200).',
      });
    }

    try {
      const client = getTursoClient();
      const schema = await discoverSchema(client, requestedTable);
      if (!schema.cedulaColumn) {
        return res.status(400).json({
          error: `La tabla "${schema.activeTable}" no contiene la columna N_CEDULA.`,
        });
      }

      const selectFrom = buildSelectClause(schema);
      const cIdent = `p.${quoteIdent(schema.cedulaColumn)}`;
      const queryValues: InValue[] = [];
      const seenQueryVals = new Set<string | number>();

      for (const item of cleaned) {
        for (const v of buildExactValues(item, schema.cedulaColumnType)) {
          if (typeof v === 'string' || typeof v === 'number') {
            if (!seenQueryVals.has(v)) {
              seenQueryVals.add(v);
              queryValues.push(v);
            }
          }
        }
      }

      const placeholders = queryValues.map(() => '?').join(', ');

      const start = performance.now();
      const batchRes = await client.execute({
        sql: `${selectFrom} WHERE ${cIdent} IN (${placeholders})`,
        args: queryValues,
      });
      const items = await formatAndEnrichRows(
        client,
        batchRes.rows as Record<string, unknown>[],
        schema
      );
      const queryTimeMs = Math.round((performance.now() - start) * 100) / 100;

      const foundSet = new Set(items.map((r) => String(r[schema.cedulaColumn!] ?? '')));
      const missingCedulas = cleaned.filter((c) => !foundSet.has(c));

      await recordQueryLog(
        client,
        req,
        (req as AuthenticatedRequest).authUser,
        'batch',
        `${cleaned.length} cédulas`,
        items.length
      );

      return res.json({
        totalRequested: cleaned.length,
        matchedCount: items.length,
        missingCount: missingCedulas.length,
        items,
        missingCedulas,
        columns: schema.columns,
        cedulaColumn: schema.cedulaColumn,
        table: schema.activeTable,
        relation: schema.relation,
        queryTimeMs,
      });
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  app.get(
    '/api/padron/export',
    requireAuth,
    requirePermission('canExport'),
    async (req: Request, res: Response) => {
    const requestedTable = typeof req.query.table === 'string' ? req.query.table.trim() : undefined;
    const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const searchColReq = typeof req.query.searchCol === 'string' ? req.query.searchCol.trim() : '';

    try {
      const client = getTursoClient();
      const schema = await discoverSchema(client, requestedTable);
      const orderCol = schema.cedulaColumn ?? schema.baseColumns[0]?.name;

      if (!orderCol) {
        return res.status(400).json({ error: 'La tabla no tiene columnas exportables.' });
      }

      const allowedSearchCol =
        searchColReq && schema.columns.some((c) => c.name === searchColReq)
          ? searchColReq
          : orderCol;

      let whereClause = '';
      const args: InValue[] = [];
      if (search.length > 0) {
        const rel = schema.relation;
        const isRelDepartDes = rel && allowedSearchCol === 'DEPART_DES' && rel.departDesCol;
        const isRelDistritoDes = rel && allowedSearchCol === 'DISTRITO_DES' && rel.distritoDesCol;

        if (isRelDepartDes || isRelDistritoDes) {
          const targetLkpCol = isRelDepartDes ? rel.departDesCol! : rel.distritoDesCol!;
          whereClause = `WHERE EXISTS (
            SELECT 1 FROM ${quoteIdent(rel.lookupTable)} d_sub
            WHERE d_sub.${quoteIdent(rel.lookupDepartCol)} = p.${quoteIdent(rel.sourceDepartCol)}
              AND d_sub.${quoteIdent(rel.lookupDistritoCol)} = p.${quoteIdent(rel.sourceDistritoCol)}
              AND d_sub.${quoteIdent(targetLkpCol)} LIKE ? ESCAPE '\\'
          )`;
          args.push(`%${escapeLike(search)}%`);
        } else {
          const sIdent = `p.${quoteIdent(allowedSearchCol)}`;
          const isCedulaSearch = allowedSearchCol === schema.cedulaColumn;
          const upperBound = isCedulaSearch ? incrementLastChar(search) : null;

          if (isCedulaSearch && !isIntegerColumnType(schema.cedulaColumnType) && upperBound) {
            whereClause = `WHERE ${sIdent} >= ? AND ${sIdent} < ?`;
            args.push(search, upperBound);
          } else if (isCedulaSearch) {
            whereClause = `WHERE ${sIdent} LIKE ? ESCAPE '\\'`;
            args.push(`${escapeLike(search)}%`);
          } else {
            whereClause = `WHERE ${sIdent} LIKE ? ESCAPE '\\'`;
            args.push(`%${escapeLike(search)}%`);
          }
        }
      }

      const selectFrom = buildSelectClause(schema);
      const exportRes = await client.execute({
        sql: `${selectFrom} ${whereClause} ORDER BY p.${quoteIdent(orderCol)} ASC LIMIT 5000`,
        args,
      });
      const enrichedRows = await formatAndEnrichRows(
        client,
        exportRes.rows as Record<string, unknown>[],
        schema
      );

      const headerLine = schema.columns.map((c) => sanitizeCsvCell(c.name)).join(',');
      const bodyLines = enrichedRows.map((row) =>
        schema.columns.map((c) => sanitizeCsvCell(row[c.name])).join(',')
      );

      const csv = '\uFEFF' + [headerLine, ...bodyLines].join('\r\n');

      await recordQueryLog(
        client,
        req,
        (req as AuthenticatedRequest).authUser,
        'export',
        search || schema.activeTable,
        enrichedRows.length
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="padron_${schema.activeTable}.csv"`
      );
      return res.send(csv);
    } catch (err) {
      return handleDbError(res, err);
    }
  });

  if (process.env.VERCEL) {
    app.get('*', async (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) return next();
      const candidates = [
        path.resolve(__dirname, 'dist', 'index.html'),
        path.resolve(process.cwd(), 'dist', 'index.html'),
      ];
      for (const htmlPath of candidates) {
        try {
          const template = await fs.readFile(htmlPath, 'utf-8');
          const finalHtml = await injectDynamicHeadTags(template, req);
          res.setHeader('Cache-Control', 'no-store, must-revalidate');
          return res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(finalHtml);
        } catch {
          // Try next candidate
        }
      }
      return next();
    });
  }

  return app;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function injectDynamicHeadTags(html: string, req: Request): Promise<string> {
  try {
    const config = getTursoConfig();
    const settings = config
      ? await getStoredSiteSettings(getTursoClient(), Boolean(process.env.VERCEL))
      : DEFAULT_SITE_SETTINGS;
    const versionHash = crypto
      .createHash('sha1')
      .update(
        `${settings.faviconImageUrl}|${settings.mainTitle}|${settings.organizationLabel}|${settings.subtitle}`
      )
      .digest('hex')
      .slice(0, 10);

    const rawProto = req.headers['x-forwarded-proto'];
    const proto =
      typeof rawProto === 'string'
        ? rawProto.split(',')[0].trim()
        : req.protocol || 'https';
    const rawHost = req.headers['x-forwarded-host'] ?? req.headers.host;
    const host = typeof rawHost === 'string' ? rawHost.split(',')[0].trim() : '';

    const faviconRel = `/api/favicon?v=${versionHash}`;
    const faviconAbs = host ? `${proto}://${host}${faviconRel}` : faviconRel;

    const fullTitle = escapeHtmlAttr(`${settings.mainTitle} · ${settings.organizationLabel}`);
    const ogTitle = escapeHtmlAttr(settings.mainTitle);
    const ogDesc = escapeHtmlAttr(`${settings.organizationLabel} · ${settings.subtitle}`);
    const faviconEsc = escapeHtmlAttr(faviconAbs);
    const faviconRelEsc = escapeHtmlAttr(faviconRel);

    return html
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${fullTitle}</title>`)
      .replace(
        /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:title" content="${ogTitle}" />`
      )
      .replace(
        /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:description" content="${ogDesc}" />`
      )
      .replace(
        /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:image" content="${faviconEsc}" />`
      )
      .replace(
        /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="twitter:image" content="${faviconEsc}" />`
      )
      .replace(
        /<link\s+rel="icon"[^>]*\/?>/i,
        `<link rel="icon" href="${faviconRelEsc}" />`
      )
      .replace(
        /<link\s+rel="apple-touch-icon"[^>]*\/?>/i,
        `<link rel="apple-touch-icon" href="${faviconRelEsc}" />`
      );
  } catch {
    return html;
  }
}

async function startServer() {
  const app = createApiApp();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET') return next();
      const urlPath = req.path || '/';
      if (
        urlPath.startsWith('/api/') ||
        urlPath.startsWith('/@') ||
        urlPath.startsWith('/src/') ||
        urlPath.startsWith('/node_modules/') ||
        urlPath.startsWith('/assets/') ||
        /\.[a-z0-9]{1,8}$/i.test(urlPath)
      ) {
        return next();
      }
      try {
        const template = await fs.readFile(path.resolve(__dirname, 'index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const finalHtml = await injectDynamicHeadTags(transformed, req);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(finalHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { index: false }));
    app.get('*', async (req: Request, res: Response) => {
      try {
        const template = await fs.readFile(path.join(distPath, 'index.html'), 'utf-8');
        const finalHtml = await injectDynamicHeadTags(template, req);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(finalHtml);
      } catch {
        res.sendFile(path.join(distPath, 'index.html'));
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor Padrón Turso activo en http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Error fatal al iniciar el servidor:', err);
    process.exit(1);
  });
}
