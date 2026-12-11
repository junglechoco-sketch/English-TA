// 계정 · 로그인 세션 · 역할 권한
import crypto from 'node:crypto';
import { load, save, newId, nowIso } from './db.mjs';

const COOKIE = 'eta_sid';
const SESSION_DAYS = 14;

export const ROLES = {
  owner: '원장',
  teacher: '강사',
  assistant: '조교',
};

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [, salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(String(password), salt, 64);
  const known = Buffer.from(hash, 'hex');
  return known.length === test.length && crypto.timingSafeEqual(known, test);
}

function tokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function publicUser(u) {
  if (!u) return null;
  return { id: u.id, username: u.username, name: u.name, role: u.role, roleLabel: ROLES[u.role], active: u.active !== false };
}

export function currentUser(req) {
  const token = parseCookies(req)[COOKIE];
  if (!token) return null;
  const db = load();
  const h = tokenHash(token);
  const s = db.sessions.find((x) => x.id === h);
  if (!s || new Date(s.expiresAt) < new Date()) return null;
  const u = db.users.find((x) => x.id === s.userId && x.active !== false);
  return u || null;
}

export function startSession(res, user, req) {
  const db = load();
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000);
  db.sessions = db.sessions.filter((s) => new Date(s.expiresAt) > new Date());
  db.sessions.push({ id: tokenHash(token), userId: user.id, createdAt: nowIso(), expiresAt: expires.toISOString() });
  save();
  const secure = String(req?.headers?.['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`);
}

export function endSession(req, res) {
  const token = parseCookies(req)[COOKIE];
  if (token) {
    const db = load();
    const h = tokenHash(token);
    db.sessions = db.sessions.filter((s) => s.id !== h);
    save();
  }
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

export function createUser({ username, name, role, password }) {
  const db = load();
  const uname = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(uname)) throw httpError(400, '아이디는 영문 소문자·숫자·._- 3~30자로 입력하세요.');
  if (db.users.some((u) => u.username === uname)) throw httpError(400, '이미 있는 아이디입니다.');
  if (!ROLES[role]) throw httpError(400, '역할이 올바르지 않습니다.');
  if (String(password || '').length < 6) throw httpError(400, '비밀번호는 6자 이상이어야 합니다.');
  if (!String(name || '').trim()) throw httpError(400, '이름을 입력하세요.');
  const user = {
    id: newId('usr'),
    username: uname,
    name: String(name).trim(),
    role,
    passwordHash: hashPassword(password),
    active: true,
    createdAt: nowIso(),
  };
  db.users.push(user);
  return user;
}

export function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

// ── 권한 ──
export function canSeeClass(user, cls) {
  if (!user || !cls || cls.deleted) return false;
  if (user.role === 'owner') return true;
  if (user.role === 'teacher') return cls.teacherId === user.id;
  if (user.role === 'assistant') return (cls.assistantIds || []).includes(user.id);
  return false;
}

export function visibleClasses(user) {
  return load().classes.filter((c) => canSeeClass(user, c));
}

export function requireClass(user, classId) {
  const cls = load().classes.find((c) => c.id === classId && !c.deleted);
  if (!cls) throw httpError(404, '반을 찾을 수 없습니다.');
  if (!canSeeClass(user, cls)) throw httpError(403, '이 반에 대한 권한이 없습니다.');
  return cls;
}

export function requireRole(user, ...roles) {
  if (!user) throw httpError(401, '로그인이 필요합니다.');
  if (!roles.includes(user.role)) throw httpError(403, `${roles.map((r) => ROLES[r]).join('·')}만 할 수 있는 작업입니다.`);
}
