import { createHash, createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { isSameOriginRequest as matchesAdminOrigin } from './adminRequestOrigin.ts';
import type { AdminRole, WorkerPermissions } from './adminRoles.ts';
import { isSessionRevoked, revokeSession } from './adminSessionRevocation.ts';
import { getWorkerSync, passwordFingerprint, verifyWorkerCredentials } from './workers.ts';

const COOKIE_NAME = 'banyamore-admin-session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;
const REMEMBERED_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_MAX_TRACKED_KEYS = 10_000;
const MIN_PRODUCTION_SESSION_SECRET_LENGTH = 32;
const MIN_PRODUCTION_PASSWORD_LENGTH = 12;

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export type AdminIdentity = {
  login: string;
  role: AdminRole;
  /** Only for role 'worker'. */
  workerId?: string;
  name?: string;
  permissions?: WorkerPermissions;
};

type AdminAccount = { login: string; role: AdminRole; password: string };

const isAdminRole = (value: unknown): value is AdminRole =>
  value === 'admin' || value === 'owner' || value === 'director' || value === 'copy';

const additionalAccounts = (): AdminAccount[] => {
  const raw = process.env.ADMIN_USERS_JSON?.trim();
  if (!raw) return [];

  const parsed = JSON.parse(raw) as unknown;
  if (!Array.isArray(parsed)) throw new Error('ADMIN_USERS_JSON must be an array.');

  return parsed.map((value) => {
    if (!value || typeof value !== 'object') throw new Error('Invalid admin account.');
    const account = value as { login?: unknown; password?: unknown; role?: unknown };
    if (
      typeof account.login !== 'string'
      || typeof account.password !== 'string'
      || !account.login.trim()
      || !account.password
      || !isAdminRole(account.role)
    ) {
      throw new Error('Invalid admin account.');
    }
    return { login: account.login.trim(), password: account.password, role: account.role };
  });
};

const requireAdminConfig = () => {
  const configured = [
    {
      role: 'admin' as const,
      login: process.env.ADMIN_ADMIN_LOGIN?.trim() ?? '',
      password: process.env.ADMIN_ADMIN_PASSWORD ?? '',
    },
    {
      role: 'owner' as const,
      login: process.env.ADMIN_OWNER_LOGIN?.trim() ?? '',
      password: process.env.ADMIN_OWNER_PASSWORD ?? '',
    },
    {
      role: 'director' as const,
      login: process.env.ADMIN_DIRECTOR_LOGIN?.trim() ?? '',
      password: process.env.ADMIN_DIRECTOR_PASSWORD ?? '',
    },
    {
      role: 'copy' as const,
      login: process.env.ADMIN_COPY_LOGIN?.trim() ?? '',
      password: process.env.ADMIN_COPY_PASSWORD ?? '',
    },
  ];
  const partiallyConfigured = configured.some((account) => Boolean(account.login) !== Boolean(account.password));
  const accounts: AdminAccount[] = [
    ...configured.filter((account) => account.login && account.password),
    ...additionalAccounts(),
  ];
  const sessionSecret = process.env.ADMIN_SESSION_SECRET ?? '';

  if (
    !sessionSecret ||
    (process.env.NODE_ENV === 'production' && sessionSecret.length < MIN_PRODUCTION_SESSION_SECRET_LENGTH) ||
    partiallyConfigured ||
    !accounts.length ||
    (process.env.NODE_ENV === 'production' && accounts.some((account) => account.password.length < MIN_PRODUCTION_PASSWORD_LENGTH)) ||
    new Set(accounts.map((account) => account.login)).size !== accounts.length
  ) {
    throw new Error('Admin authentication is not configured.');
  }

  return { accounts, sessionSecret };
};

const sign = (value: string) => {
  const { sessionSecret } = requireAdminConfig();

  return createHmac('sha256', sessionSecret).update(value).digest('hex');
};

const digest = (value: string) => createHash('sha256').update(value).digest();

const safeEqual = (left: string, right: string) => timingSafeEqual(digest(left), digest(right));

const accountFingerprint = (password: string) => sign(`pw:${password}`).slice(0, 16);

export const isAdminAuthConfigured = () => {
  try {
    requireAdminConfig();
    return true;
  } catch {
    return false;
  }
};

/** Logins of env-configured accounts (worker logins must not collide with them). */
export const adminAccountLogins = (): string[] => {
  try {
    return requireAdminConfig().accounts.map((account) => account.login);
  } catch {
    return [];
  }
};

export const isSameOriginRequest = (request: Request) =>
  matchesAdminOrigin(request, process.env.ADMIN_PUBLIC_ORIGIN?.trim());

export const authenticateAdminCredentials = (login: string, password: string): AdminIdentity | null => {
  const config = requireAdminConfig();

  for (const account of config.accounts) {
    const loginMatches = safeEqual(login, account.login);
    const passwordMatches = safeEqual(password, account.password);

    if (loginMatches && passwordMatches) {
      return { login: account.login, role: account.role };
    }
  }

  const worker = verifyWorkerCredentials(login, password);
  return worker
    ? { login: worker.login, role: 'worker', workerId: worker.id, name: worker.name, permissions: worker.permissions }
    : null;
};

export const isLoginRateLimited = (key: string) => {
  const now = Date.now();
  pruneLoginAttempts(now);
  const attempt = loginAttempts.get(key);

  if (!attempt || attempt.resetAt <= now) {
    return false;
  }

  return attempt.count >= LOGIN_MAX_ATTEMPTS;
};

export const recordFailedLogin = (key: string) => {
  const now = Date.now();
  pruneLoginAttempts(now);
  const attempt = loginAttempts.get(key);

  if (!attempt || attempt.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return;
  }

  attempt.count += 1;
};

const pruneLoginAttempts = (now: number) => {
  for (const [key, attempt] of loginAttempts) {
    if (attempt.resetAt <= now) loginAttempts.delete(key);
  }

  if (loginAttempts.size <= LOGIN_MAX_TRACKED_KEYS) return;

  const excess = loginAttempts.size - LOGIN_MAX_TRACKED_KEYS;
  let removed = 0;
  for (const key of loginAttempts.keys()) {
    loginAttempts.delete(key);
    removed += 1;
    if (removed >= excess) break;
  }
};

export const clearFailedLogins = (key: string) => {
  loginAttempts.delete(key);
};

export { getClientRateLimitKey } from './clientIp.ts';

export const createSessionValue = (identity: AdminIdentity, maxAgeSeconds: number) => {
  const worker = identity.role === 'worker' && identity.workerId ? getWorkerSync(identity.workerId) : null;
  if (identity.role === 'worker' && !worker) throw new Error('Unknown worker.');
  const account = identity.role === 'worker'
    ? null
    : requireAdminConfig().accounts.find((candidate) => candidate.login === identity.login && candidate.role === identity.role);
  if (identity.role !== 'worker' && !account) throw new Error('Unknown account.');
  const payload = Buffer.from(
    JSON.stringify({
      login: identity.login,
      role: identity.role,
      sid: randomUUID(),
      expiresAt: Date.now() + maxAgeSeconds * 1000,
      ...(worker ? { workerId: worker.id, pw: passwordFingerprint(worker.passwordHash) } : {}),
      ...(account ? { pw: accountFingerprint(account.password) } : {}),
    }),
  ).toString('base64url');

  return `${payload}.${sign(payload)}`;
};

type SessionPayload = {
  login?: string;
  role?: AdminRole;
  sid?: string;
  expiresAt?: number;
  workerId?: string;
  pw?: string;
};

const readSignedSession = (sessionValue: string | undefined): SessionPayload | null => {
  if (!sessionValue) return null;

  try {
    const [payload, signature] = sessionValue.split('.');

    if (!payload || !signature || !safeEqual(signature, sign(payload))) {
      return null;
    }

    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionPayload;
  } catch {
    return null;
  }
};

export const getAdminSessionFromValue = (sessionValue: string | undefined): AdminIdentity | null => {
  try {
    const session = readSignedSession(sessionValue);
    if (!session) return null;

    if (typeof session.expiresAt !== 'number' || session.expiresAt <= Date.now()) {
      return null;
    }

    if (typeof session.sid !== 'string' || !session.sid || isSessionRevoked(session.sid)) {
      return null;
    }

    const { accounts } = requireAdminConfig();

    if (session.role === 'worker') {
      // Re-checked on every request: a deleted, disabled or re-passworded worker is logged out.
      const worker = typeof session.workerId === 'string' ? getWorkerSync(session.workerId) : null;
      if (!worker || worker.disabled || session.pw !== passwordFingerprint(worker.passwordHash)) return null;
      return {
        login: worker.login,
        role: 'worker',
        workerId: worker.id,
        name: worker.name,
        permissions: { ...worker.permissions },
      };
    }

    const account = accounts.find(
      (candidate) => candidate.login === session.login && candidate.role === session.role,
    );

    return account && session.pw === accountFingerprint(account.password)
      ? { login: account.login, role: account.role }
      : null;
  } catch {
    return null;
  }
};

export async function getAdminSession() {
  const cookieStore = await cookies();

  return getAdminSessionFromValue(cookieStore.get(COOKIE_NAME)?.value);
}

/** True for staff sessions only (workers do not count). */
export async function hasAdminSession() {
  const session = await getAdminSession();
  return session !== null && session.role !== 'worker';
}

const OWNER_LEVEL: AdminRole[] = ['owner', 'director'];
// 'copy' only reaches routes that list it explicitly.
const DEFAULT_ROLES: AdminRole[] = ['admin', 'owner', 'director'];

/**
 * Guard for API routes. Returns the session or a ready 401/403 response.
 * - roles: allowed roles; 'owner' and 'director' are equivalent (owner-level). Default: admin, owner, director (not 'copy', not 'worker').
 * - permission: workers are admitted only with this permission (and admitted even if roles omits 'worker').
 * - mutating: same-origin check; default true for any method except GET/HEAD.
 */
export async function requireSession(
  request: Request,
  options: { roles?: AdminRole[]; permission?: keyof WorkerPermissions; mutating?: boolean } = {},
): Promise<{ session: AdminIdentity; response?: undefined } | { response: NextResponse; session?: undefined }> {
  const mutating = options.mutating ?? !['GET', 'HEAD'].includes(request.method.toUpperCase());
  if (mutating && !isSameOriginRequest(request)) {
    return { response: NextResponse.json({ ok: false, message: 'Forbidden.' }, { status: 403 }) };
  }

  const session = await getAdminSession();
  if (!session) {
    return { response: NextResponse.json({ ok: false, message: 'Требуется вход.' }, { status: 401 }) };
  }

  const roles = new Set(options.roles ?? DEFAULT_ROLES);
  if (OWNER_LEVEL.some((role) => roles.has(role))) OWNER_LEVEL.forEach((role) => roles.add(role));
  if (options.permission) roles.add('worker');

  const allowed = roles.has(session.role)
    && (session.role !== 'worker' || !options.permission || session.permissions?.[options.permission] === true);

  return allowed
    ? { session }
    : { response: NextResponse.json({ ok: false, message: 'Недостаточно прав.' }, { status: 403 }) };
}

export async function setAdminSessionCookie(identity: AdminIdentity, remember = false) {
  const cookieStore = await cookies();
  const maxAge = remember ? REMEMBERED_SESSION_MAX_AGE_SECONDS : SESSION_MAX_AGE_SECONDS;

  cookieStore.set({
    name: COOKIE_NAME,
    value: createSessionValue(identity, maxAge),
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    ...(remember ? { maxAge } : {}),
    priority: 'high',
  });
}

export async function clearAdminSessionCookie() {
  const cookieStore = await cookies();
  const session = readSignedSession(cookieStore.get(COOKIE_NAME)?.value);

  if (session && typeof session.sid === 'string' && typeof session.expiresAt === 'number') {
    await revokeSession(session.sid, session.expiresAt);
  }

  cookieStore.set({
    name: COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}
