// THE MASTER AUTO ASSISTANT · 1단계 API (/api/v1/*)
import { load, save, ready, flush, newId, nowIso, localDate, audit, stamp, replaceAll, clearSample } from './db.mjs';
import {
  ROLES, currentUser, startSession, endSession, createUser, verifyPassword, hashPassword,
  publicUser, visibleClasses, requireClass, requireRole, canSeeClass, httpError,
} from './auth.mjs';

const ATT = { present: '출석', late: '지각', absent: '결석' };
const HW = { done: '완료', partial: '일부', missing: '미제출' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function send(res, code, body) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readBody(req, maxBytes = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > maxBytes) {
        reject(httpError(413, '요청 크기가 너무 큽니다.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(httpError(400, '잘못된 JSON 요청입니다.'));
      }
    });
    req.on('error', reject);
  });
}

const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const live = (arr) => arr.filter((x) => !x.deleted);
const pct = (c, t) => (t > 0 ? Math.round((c / t) * 1000) / 10 : 0);

function needDate(v, label = '날짜') {
  if (!DATE_RE.test(String(v || ''))) throw httpError(400, `${label}를 YYYY-MM-DD 형식으로 입력하세요.`);
  return v;
}

function studentView(user, s) {
  const out = { ...s };
  if (user.role === 'assistant') {
    delete out.parentPhone;
    delete out.phone;
    delete out.parentName;
  }
  return out;
}

function classStudents(classId, { includeHidden = false } = {}) {
  return load().students
    .filter((s) => s.classId === classId && !s.deleted && (includeHidden || s.status !== 'hidden'))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

function threshold() {
  return Number(load().settings.retestThreshold) || 80;
}

function testStats(test) {
  const db = load();
  const scores = db.wordScores.filter((s) => s.testId === test.id && s.correct != null && !s.deleted);
  const th = threshold();
  const rates = scores.map((s) => pct(s.correct, test.total));
  const below = scores.filter((s) => pct(s.correct, test.total) < th);
  return {
    entered: scores.length,
    average: rates.length ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 10) / 10 : null,
    retestCount: below.filter((s) => !s.retestPassed).length,
    passCount: scores.length - below.length,
  };
}

function hwStats(hw) {
  const db = load();
  const checks = db.homeworkChecks.filter((c) => c.homeworkId === hw.id && !c.deleted);
  const n = classStudents(hw.classId).length;
  const done = checks.filter((c) => c.status === 'done').length;
  const partial = checks.filter((c) => c.status === 'partial').length;
  const missing = checks.filter((c) => c.status === 'missing').length;
  return { students: n, done, partial, missing, unchecked: Math.max(0, n - checks.length), rate: pct(done + partial * 0.5, n) };
}

function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + n);
  return localDate(dt);
}

function dow(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

// ───────────────────────── 라우터 ─────────────────────────
export async function handleV1(req, res) {
  const url = new URL(req.url || '/', 'http://local');
  if (!url.pathname.startsWith('/api/v1/')) return false;
  const parts = url.pathname.replace('/api/v1/', '').split('/').filter(Boolean);
  const q = url.searchParams;
  const m = req.method || 'GET';
  try {
    await ready();
    const out = await route(req, res, m, parts, q);
    await flush();
    if (out !== undefined) send(res, 200, out);
  } catch (err) {
    const code = Number(err?.statusCode) || 500;
    if (code === 500) console.error('[api]', err);
    send(res, code, { error: err instanceof Error ? err.message : '서버 오류가 발생했습니다.' });
  }
  return true;
}

async function route(req, res, m, parts, q) {
  const db = load();
  const [r0, r1, r2] = parts;

  // ── 인증 ──
  if (r0 === 'auth') {
    if (r1 === 'me' && m === 'GET') {
      const u = currentUser(req);
      return { user: publicUser(u), needsSetup: db.users.length === 0, academyName: db.settings.academyName };
    }
    if (r1 === 'setup' && m === 'POST') {
      if (db.users.length > 0) throw httpError(400, '이미 원장 계정이 있습니다.');
      const b = await readBody(req);
      const u = createUser({ ...b, role: 'owner' });
      // 샘플 반은 첫 원장이 담당 강사로도 볼 수 있게 지정
      audit(u, 'create', 'user', u.id, '최초 원장 계정 생성');
      save();
      startSession(res, u, req);
      return { user: publicUser(u) };
    }
    if (r1 === 'login' && m === 'POST') {
      const b = await readBody(req);
      const u = db.users.find((x) => x.username === str(b.username).toLowerCase());
      if (!u || u.active === false || !verifyPassword(b.password, u.passwordHash)) {
        throw httpError(401, '아이디 또는 비밀번호가 맞지 않습니다.');
      }
      startSession(res, u, req);
      return { user: publicUser(u) };
    }
    if (r1 === 'logout' && m === 'POST') {
      endSession(req, res);
      return { ok: true };
    }
    if (r1 === 'password' && m === 'POST') {
      const u = currentUser(req);
      if (!u) throw httpError(401, '로그인이 필요합니다.');
      const b = await readBody(req);
      if (!verifyPassword(b.current, u.passwordHash)) throw httpError(400, '현재 비밀번호가 맞지 않습니다.');
      if (String(b.next || '').length < 6) throw httpError(400, '새 비밀번호는 6자 이상이어야 합니다.');
      u.passwordHash = hashPassword(b.next);
      audit(u, 'update', 'user', u.id, '비밀번호 변경');
      save();
      return { ok: true };
    }
  }

  const user = currentUser(req);
  if (!user) throw httpError(401, '로그인이 필요합니다.');

  // ── 기본 정보 ──
  if (r0 === 'meta' && m === 'GET') {
    return {
      user: publicUser(user),
      classes: visibleClasses(user).map((c) => ({ ...c, studentCount: classStudents(c.id).length })),
      staff: db.users.map(publicUser),
      settings: db.settings,
      today: localDate(),
    };
  }

  // ── 반 (원장) ──
  if (r0 === 'classes') {
    if (m === 'GET') return visibleClasses(user);
    requireRole(user, 'owner');
    const b = m === 'DELETE' ? {} : await readBody(req);
    const fields = (src, cls) => {
      cls.name = str(src.name, 60) || cls.name;
      if (!cls.name) throw httpError(400, '반 이름을 입력하세요.');
      cls.level = str(src.level, 80);
      cls.days = (Array.isArray(src.days) ? src.days : []).map(Number).filter((d) => d >= 0 && d <= 6);
      cls.startTime = str(src.startTime, 5);
      cls.endTime = str(src.endTime, 5);
      const staff = new Map(db.users.map((u) => [u.id, u]));
      cls.teacherId = src.teacherId && staff.get(src.teacherId)?.role === 'teacher' ? src.teacherId : null;
      cls.assistantIds = (Array.isArray(src.assistantIds) ? src.assistantIds : []).filter((id) => staff.get(id)?.role === 'assistant');
      return cls;
    };
    if (m === 'POST' && !r1) {
      const cls = stamp(user, fields(b, { id: newId('cls'), deleted: false }), true);
      db.classes.push(cls);
      audit(user, 'create', 'class', cls.id, cls.name);
      save();
      return cls;
    }
    const cls = db.classes.find((c) => c.id === r1 && !c.deleted);
    if (!cls) throw httpError(404, '반을 찾을 수 없습니다.');
    if (m === 'PUT') {
      stamp(user, fields(b, cls));
      audit(user, 'update', 'class', cls.id, cls.name);
      save();
      return cls;
    }
    if (m === 'DELETE') {
      if (classStudents(cls.id).length) throw httpError(400, '학생이 남아 있는 반은 숨길 수 없습니다. 학생을 먼저 다른 반으로 옮기세요.');
      cls.deleted = true;
      stamp(user, cls);
      audit(user, 'hide', 'class', cls.id, cls.name);
      save();
      return { ok: true };
    }
  }

  // ── 학생 ──
  if (r0 === 'students') {
    if (m === 'GET' && !r1) {
      const ids = new Set(visibleClasses(user).map((c) => c.id));
      const classId = q.get('classId');
      const includeHidden = q.get('includeHidden') === '1';
      const term = str(q.get('q')).toLowerCase();
      return db.students
        .filter((s) => !s.deleted && ids.has(s.classId) && (!classId || s.classId === classId))
        .filter((s) => includeHidden || s.status !== 'hidden')
        .filter((s) => !term || [s.name, s.school, s.grade].join(' ').toLowerCase().includes(term))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
        .map((s) => studentView(user, s));
    }
    requireRole(user, 'owner', 'teacher');
    const fields = (src, s) => {
      s.name = str(src.name, 40);
      if (!s.name) throw httpError(400, '학생 이름을 입력하세요.');
      requireClass(user, src.classId);
      s.classId = src.classId;
      s.school = str(src.school, 40);
      s.grade = str(src.grade, 10);
      s.phone = str(src.phone, 20);
      s.parentName = str(src.parentName, 40);
      s.parentPhone = str(src.parentPhone, 20);
      s.memo = str(src.memo, 2000);
      return s;
    };
    if (m === 'POST' && !r1) {
      const b = await readBody(req);
      const s = stamp(user, fields(b, { id: newId('stu'), status: 'active', deleted: false }), true);
      db.students.push(s);
      audit(user, 'create', 'student', s.id, s.name);
      save();
      return s;
    }
    const s = db.students.find((x) => x.id === r1 && !x.deleted);
    if (!s) throw httpError(404, '학생을 찾을 수 없습니다.');
    requireClass(user, s.classId);
    if (m === 'PUT' && !r2) {
      const b = await readBody(req);
      stamp(user, fields(b, s));
      audit(user, 'update', 'student', s.id, s.name);
      save();
      return s;
    }
    if (m === 'POST' && (r2 === 'hide' || r2 === 'restore')) {
      s.status = r2 === 'hide' ? 'hidden' : 'active';
      stamp(user, s);
      audit(user, r2, 'student', s.id, s.name);
      save();
      return s;
    }
  }

  // ── 출결 ──
  if (r0 === 'attendance') {
    if (r1 === 'history' && m === 'GET') {
      const cls = requireClass(user, q.get('classId'));
      const days = Math.min(120, Number(q.get('days')) || 28);
      const from = addDays(localDate(), -days);
      const recs = live(db.attendance).filter((a) => a.classId === cls.id && a.date >= from);
      const dates = [...new Set(recs.map((a) => a.date))].sort();
      const map = {};
      for (const a of recs) map[`${a.studentId}|${a.date}`] = a.status;
      return { dates, students: classStudents(cls.id).map((s) => ({ id: s.id, name: s.name })), map };
    }
    const cls = requireClass(user, q.get('classId'));
    const date = needDate(q.get('date'));
    if (m === 'GET') {
      const recs = live(db.attendance).filter((a) => a.classId === cls.id && a.date === date);
      return {
        students: classStudents(cls.id).map((s) => ({ id: s.id, name: s.name, school: s.school, grade: s.grade })),
        records: Object.fromEntries(recs.map((a) => [a.studentId, { status: a.status, note: a.note || '' }])),
        scheduled: (cls.days || []).includes(dow(date)),
      };
    }
    if (m === 'PUT') {
      const b = await readBody(req);
      const allowed = new Set(classStudents(cls.id).map((s) => s.id));
      let changed = 0;
      for (const e of Array.isArray(b.entries) ? b.entries : []) {
        if (!allowed.has(e.studentId)) continue;
        const existing = db.attendance.find((a) => a.classId === cls.id && a.date === date && a.studentId === e.studentId && !a.deleted);
        if (!e.status) {
          if (existing) { existing.deleted = true; stamp(user, existing); changed++; }
          continue;
        }
        if (!ATT[e.status]) continue;
        if (existing) {
          if (existing.status !== e.status || (existing.note || '') !== str(e.note, 200)) {
            existing.status = e.status;
            existing.note = str(e.note, 200);
            stamp(user, existing);
            changed++;
          }
        } else {
          db.attendance.push(stamp(user, { id: newId('att'), classId: cls.id, date, studentId: e.studentId, status: e.status, note: str(e.note, 200), deleted: false }, true));
          changed++;
        }
      }
      if (changed) audit(user, 'save', 'attendance', cls.id, `${cls.name} ${date} 출결 ${changed}건`);
      save();
      return { ok: true, changed };
    }
  }

  // ── 단어 시험 ──
  if (r0 === 'word-tests') {
    if (m === 'GET' && !r1) {
      const ids = new Set(visibleClasses(user).map((c) => c.id));
      const classId = q.get('classId');
      return live(db.wordTests)
        .filter((t) => ids.has(t.classId) && (!classId || t.classId === classId))
        .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt))
        .slice(0, 200)
        .map((t) => ({ ...t, stats: testStats(t) }));
    }
    if (m === 'POST' && !r1) {
      requireRole(user, 'owner', 'teacher');
      const b = await readBody(req);
      const cls = requireClass(user, b.classId);
      const total = Math.round(Number(b.total));
      if (!(total >= 1 && total <= 500)) throw httpError(400, '문항 수는 1~500 사이로 입력하세요.');
      const t = stamp(user, {
        id: newId('wt'), classId: cls.id, date: needDate(b.date, '시험 날짜'),
        title: str(b.title, 80) || '단어 시험', range: str(b.range, 120), total, deleted: false,
      }, true);
      db.wordTests.push(t);
      audit(user, 'create', 'wordTest', t.id, `${cls.name} ${t.title}`);
      save();
      return t;
    }
    const t = db.wordTests.find((x) => x.id === r1 && !x.deleted);
    if (!t) throw httpError(404, '시험을 찾을 수 없습니다.');
    const cls = requireClass(user, t.classId);
    if (m === 'GET' && !r2) {
      const scores = Object.fromEntries(live(db.wordScores).filter((s) => s.testId === t.id).map((s) => [s.studentId, { correct: s.correct, retestPassed: !!s.retestPassed }]));
      return { test: t, className: cls.name, students: classStudents(cls.id).map((s) => ({ id: s.id, name: s.name })), scores, threshold: threshold(), stats: testStats(t) };
    }
    if (m === 'PUT' && r2 === 'scores') {
      const b = await readBody(req);
      const allowed = new Set(classStudents(cls.id).map((s) => s.id));
      let changed = 0;
      for (const e of Array.isArray(b.scores) ? b.scores : []) {
        if (!allowed.has(e.studentId)) continue;
        const has = e.correct !== null && e.correct !== '' && e.correct !== undefined;
        const correct = has ? Math.round(Number(e.correct)) : null;
        if (has && !(correct >= 0 && correct <= t.total)) throw httpError(400, `맞은 개수는 0~${t.total} 사이여야 합니다.`);
        const ex = db.wordScores.find((s) => s.testId === t.id && s.studentId === e.studentId && !s.deleted);
        if (ex) {
          if (ex.correct !== correct || !!ex.retestPassed !== !!e.retestPassed) {
            ex.correct = correct;
            ex.retestPassed = !!e.retestPassed;
            stamp(user, ex);
            changed++;
          }
        } else if (has) {
          db.wordScores.push(stamp(user, { id: newId('ws'), testId: t.id, studentId: e.studentId, correct, retestPassed: !!e.retestPassed, deleted: false }, true));
          changed++;
        }
      }
      if (changed) audit(user, 'save', 'wordScores', t.id, `${cls.name} ${t.title} 점수 ${changed}건`);
      save();
      return { ok: true, changed, stats: testStats(t) };
    }
    requireRole(user, 'owner', 'teacher');
    if (m === 'PUT' && !r2) {
      const b = await readBody(req);
      const total = Math.round(Number(b.total));
      const maxScore = Math.max(0, ...live(db.wordScores).filter((s) => s.testId === t.id).map((s) => s.correct || 0));
      if (!(total >= 1 && total <= 500) || total < maxScore) throw httpError(400, `문항 수는 입력된 최고 점수(${maxScore}) 이상이어야 합니다.`);
      t.title = str(b.title, 80) || t.title;
      t.range = str(b.range, 120);
      t.date = needDate(b.date, '시험 날짜');
      t.total = total;
      stamp(user, t);
      audit(user, 'update', 'wordTest', t.id, t.title);
      save();
      return t;
    }
    if (m === 'DELETE') {
      t.deleted = true;
      stamp(user, t);
      audit(user, 'hide', 'wordTest', t.id, t.title);
      save();
      return { ok: true };
    }
  }

  // ── 숙제 ──
  if (r0 === 'homework') {
    if (m === 'GET' && !r1) {
      const ids = new Set(visibleClasses(user).map((c) => c.id));
      const classId = q.get('classId');
      return live(db.homework)
        .filter((h) => ids.has(h.classId) && (!classId || h.classId === classId))
        .sort((a, b) => (b.dueDate + b.createdAt).localeCompare(a.dueDate + a.createdAt))
        .slice(0, 200)
        .map((h) => ({ ...h, stats: hwStats(h) }));
    }
    if (m === 'POST' && !r1) {
      requireRole(user, 'owner', 'teacher');
      const b = await readBody(req);
      const cls = requireClass(user, b.classId);
      const title = str(b.title, 120);
      if (!title) throw httpError(400, '숙제 내용을 입력하세요.');
      const assignedDate = needDate(b.assignedDate, '내준 날짜');
      const dueDate = needDate(b.dueDate, '마감 날짜');
      if (dueDate < assignedDate) throw httpError(400, '마감 날짜가 내준 날짜보다 빠릅니다.');
      const h = stamp(user, { id: newId('hw'), classId: cls.id, title, assignedDate, dueDate, deleted: false }, true);
      db.homework.push(h);
      audit(user, 'create', 'homework', h.id, `${cls.name} ${title}`);
      save();
      return h;
    }
    const h = db.homework.find((x) => x.id === r1 && !x.deleted);
    if (!h) throw httpError(404, '숙제를 찾을 수 없습니다.');
    const cls = requireClass(user, h.classId);
    if (m === 'GET' && !r2) {
      const checks = Object.fromEntries(live(db.homeworkChecks).filter((c) => c.homeworkId === h.id).map((c) => [c.studentId, c.status]));
      return { homework: h, className: cls.name, students: classStudents(cls.id).map((s) => ({ id: s.id, name: s.name })), checks, stats: hwStats(h) };
    }
    if (m === 'PUT' && r2 === 'checks') {
      const b = await readBody(req);
      const allowed = new Set(classStudents(cls.id).map((s) => s.id));
      let changed = 0;
      for (const e of Array.isArray(b.checks) ? b.checks : []) {
        if (!allowed.has(e.studentId)) continue;
        const ex = db.homeworkChecks.find((c) => c.homeworkId === h.id && c.studentId === e.studentId && !c.deleted);
        if (!e.status) {
          if (ex) { ex.deleted = true; stamp(user, ex); changed++; }
          continue;
        }
        if (!HW[e.status]) continue;
        if (ex) {
          if (ex.status !== e.status) { ex.status = e.status; stamp(user, ex); changed++; }
        } else {
          db.homeworkChecks.push(stamp(user, { id: newId('hc'), homeworkId: h.id, studentId: e.studentId, status: e.status, deleted: false }, true));
          changed++;
        }
      }
      if (changed) audit(user, 'save', 'homeworkChecks', h.id, `${cls.name} ${h.title} 확인 ${changed}건`);
      save();
      return { ok: true, changed, stats: hwStats(h) };
    }
    requireRole(user, 'owner', 'teacher');
    if (m === 'PUT' && !r2) {
      const b = await readBody(req);
      h.title = str(b.title, 120) || h.title;
      h.assignedDate = needDate(b.assignedDate, '내준 날짜');
      h.dueDate = needDate(b.dueDate, '마감 날짜');
      if (h.dueDate < h.assignedDate) throw httpError(400, '마감 날짜가 내준 날짜보다 빠릅니다.');
      stamp(user, h);
      audit(user, 'update', 'homework', h.id, h.title);
      save();
      return h;
    }
    if (m === 'DELETE') {
      h.deleted = true;
      stamp(user, h);
      audit(user, 'hide', 'homework', h.id, h.title);
      save();
      return { ok: true };
    }
  }

  // ── 대시보드 ──
  if (r0 === 'dashboard' && m === 'GET') return dashboard(user, q.get('date') || localDate());

  // ── 학부모 피드백용 주간 데이터 ──
  if (r0 === 'feedback-data' && m === 'GET') {
    const cls = requireClass(user, q.get('classId'));
    const to = needDate(q.get('to') || localDate());
    const from = needDate(q.get('from') || addDays(to, -6));
    return weeklyClassGroup(cls, from, to);
  }

  // ── 직원 계정 (원장) ──
  if (r0 === 'users') {
    requireRole(user, 'owner');
    if (m === 'GET') return db.users.map(publicUser);
    const b = await readBody(req);
    if (m === 'POST' && !r1) {
      const u = createUser(b);
      audit(user, 'create', 'user', u.id, `${ROLES[u.role]} ${u.name}`);
      save();
      return publicUser(u);
    }
    const u = db.users.find((x) => x.id === r1);
    if (!u) throw httpError(404, '계정을 찾을 수 없습니다.');
    if (m === 'PUT') {
      if (b.name !== undefined) u.name = str(b.name, 40) || u.name;
      if (b.role !== undefined && ROLES[b.role]) {
        if (u.id === user.id && b.role !== 'owner') throw httpError(400, '본인의 원장 권한은 해제할 수 없습니다.');
        u.role = b.role;
      }
      if (b.active !== undefined) {
        if (u.id === user.id && !b.active) throw httpError(400, '본인 계정은 비활성화할 수 없습니다.');
        u.active = !!b.active;
        if (!u.active) db.sessions = db.sessions.filter((s) => s.userId !== u.id);
      }
      if (b.password) {
        if (String(b.password).length < 6) throw httpError(400, '비밀번호는 6자 이상이어야 합니다.');
        u.passwordHash = hashPassword(b.password);
        db.sessions = db.sessions.filter((s) => s.userId !== u.id || u.id === user.id);
      }
      if (u.role !== 'teacher') for (const c of db.classes) if (c.teacherId === u.id) c.teacherId = null;
      if (u.role !== 'assistant') for (const c of db.classes) c.assistantIds = (c.assistantIds || []).filter((id) => id !== u.id);
      audit(user, 'update', 'user', u.id, `${u.name}${b.password ? ' (비밀번호 재설정)' : ''}`);
      save();
      return publicUser(u);
    }
  }

  // ── 설정 · 기록 · 백업 (원장) ──
  if (r0 === 'settings') {
    if (m === 'GET') return db.settings;
    requireRole(user, 'owner');
    const b = await readBody(req);
    const th = Number(b.retestThreshold);
    if (!(th >= 1 && th <= 100)) throw httpError(400, '재시험 기준은 1~100% 사이로 입력하세요.');
    db.settings.retestThreshold = th;
    if (b.academyName !== undefined) db.settings.academyName = str(b.academyName, 60) || db.settings.academyName;
    audit(user, 'update', 'settings', 'settings', `재시험 기준 ${th}%`);
    save();
    return db.settings;
  }
  if (r0 === 'audit' && m === 'GET') {
    requireRole(user, 'owner');
    return db.audit.slice(-200).reverse();
  }
  if (r0 === 'backup' && m === 'GET') {
    requireRole(user, 'owner');
    const { sessions: _sessions, ...rest } = db;
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="the-master-backup-${localDate()}.json"`);
    res.end(JSON.stringify({ ...rest, sessions: [], exportedAt: nowIso() }, null, 1));
    audit(user, 'backup', 'db', 'db', '백업 파일 내려받기');
    save();
    return undefined;
  }
  if (r0 === 'restore' && m === 'POST') {
    requireRole(user, 'owner');
    const b = await readBody(req);
    if (!Array.isArray(b?.users) || !b.users.some((u) => u.role === 'owner')) throw httpError(400, '올바른 백업 파일이 아닙니다 (원장 계정이 없음).');
    replaceAll({ ...b, sessions: db.sessions.filter((s) => b.users.some((u) => u.id === s.userId)) });
    audit(user, 'restore', 'db', 'db', '백업 파일로 복원');
    save();
    return { ok: true };
  }
  if (r0 === 'sample' && r1 === 'clear' && m === 'POST') {
    requireRole(user, 'owner');
    clearSample();
    audit(user, 'delete', 'sample', 'sample', '샘플 데이터 삭제');
    save();
    return { ok: true };
  }

  throw httpError(404, '지원하지 않는 API 경로입니다.');
}

function dashboard(user, date) {
  const db = load();
  const classes = visibleClasses(user);
  const ids = new Set(classes.map((c) => c.id));
  const nameOf = new Map(db.students.map((s) => [s.id, s.name]));
  const classOf = new Map(classes.map((c) => [c.id, c.name]));
  const day = dow(date);
  const th = threshold();

  const todays = classes
    .filter((c) => (c.days || []).includes(day))
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))
    .map((c) => {
      const studs = classStudents(c.id);
      const recs = live(db.attendance).filter((a) => a.classId === c.id && a.date === date);
      return { id: c.id, name: c.name, level: c.level, startTime: c.startTime, endTime: c.endTime, students: studs.length, checked: recs.length };
    });

  const activeStudents = db.students.filter((s) => !s.deleted && s.status !== 'hidden' && ids.has(s.classId));

  const attToday = live(db.attendance).filter((a) => a.date === date && ids.has(a.classId));
  const expected = todays.reduce((n, c) => n + c.students, 0);
  const absentees = attToday.filter((a) => a.status !== 'present').map((a) => ({
    studentId: a.studentId, name: nameOf.get(a.studentId) || '?', className: classOf.get(a.classId) || '', status: a.status, note: a.note || '',
  }));

  const testsToday = live(db.wordTests).filter((t) => t.date === date && ids.has(t.classId)).map((t) => ({ id: t.id, title: t.title, className: classOf.get(t.classId), total: t.total, stats: testStats(t) }));

  const since = addDays(date, -13);
  const retest = [];
  for (const t of live(db.wordTests).filter((t) => ids.has(t.classId) && t.date >= since && t.date <= date)) {
    for (const s of live(db.wordScores).filter((s) => s.testId === t.id && s.correct != null && !s.retestPassed)) {
      const rate = pct(s.correct, t.total);
      if (rate < th && activeStudents.some((x) => x.id === s.studentId)) {
        retest.push({ testId: t.id, studentId: s.studentId, name: nameOf.get(s.studentId) || '?', className: classOf.get(t.classId), title: t.title, date: t.date, score: `${s.correct}/${t.total}`, rate });
      }
    }
  }
  retest.sort((a, b) => b.date.localeCompare(a.date) || a.rate - b.rate);

  const missing = [];
  for (const h of live(db.homework).filter((h) => ids.has(h.classId) && h.dueDate <= date && h.dueDate >= since)) {
    const checks = new Map(live(db.homeworkChecks).filter((c) => c.homeworkId === h.id).map((c) => [c.studentId, c.status]));
    for (const s of classStudents(h.classId)) {
      const st = checks.get(s.id);
      if (st === 'missing' || st === 'partial' || !st) {
        missing.push({ homeworkId: h.id, studentId: s.id, name: s.name, className: classOf.get(h.classId), title: h.title, dueDate: h.dueDate, status: st || 'unchecked' });
      }
    }
  }
  missing.sort((a, b) => b.dueDate.localeCompare(a.dueDate));

  // 안내 필요: 최근 2주 결석 2회 이상 또는 재시험 2회 이상 또는 숙제 미제출 2회 이상
  const counts = new Map();
  const bump = (id, k) => {
    const c = counts.get(id) || { absent: 0, retest: 0, missing: 0 };
    c[k]++;
    counts.set(id, c);
  };
  for (const a of live(db.attendance).filter((a) => ids.has(a.classId) && a.date >= since && a.date <= date && a.status === 'absent')) bump(a.studentId, 'absent');
  for (const r of retest) bump(r.studentId, 'retest');
  for (const x of missing.filter((x) => x.status === 'missing')) bump(x.studentId, 'missing');
  const attention = [...counts.entries()]
    .filter(([, c]) => c.absent >= 2 || c.retest >= 2 || c.missing >= 2)
    .map(([id, c]) => {
      const s = activeStudents.find((x) => x.id === id);
      const reasons = [];
      if (c.absent >= 2) reasons.push(`결석 ${c.absent}회`);
      if (c.retest >= 2) reasons.push(`재시험 ${c.retest}회`);
      if (c.missing >= 2) reasons.push(`숙제 미제출 ${c.missing}회`);
      return s ? { studentId: id, name: s.name, className: classOf.get(s.classId), reasons } : null;
    })
    .filter(Boolean);

  return {
    date,
    threshold: th,
    todayClasses: todays,
    totals: { students: activeStudents.length, classes: classes.length },
    attendance: {
      expected,
      present: attToday.filter((a) => a.status === 'present').length,
      late: attToday.filter((a) => a.status === 'late').length,
      absent: attToday.filter((a) => a.status === 'absent').length,
      unchecked: Math.max(0, expected - attToday.length),
      list: absentees,
    },
    testsToday,
    retest: retest.slice(0, 50),
    missingHomework: missing.slice(0, 50),
    attention,
  };
}

function weeklyClassGroup(cls, from, to) {
  const db = load();
  const studs = classStudents(cls.id);
  const tests = live(db.wordTests).filter((t) => t.classId === cls.id && t.date >= from && t.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  const hws = live(db.homework).filter((h) => h.classId === cls.id && h.dueDate >= from && h.dueDate <= to);
  const th = threshold();
  const [, fm, fd] = from.split('-');
  const [, tm, td] = to.split('-');
  return {
    id: cls.id,
    name: cls.name,
    level: cls.level || '',
    schedule: `${(cls.days || []).map((d) => '일월화수목금토'[d]).join('·')} ${cls.startTime || ''}~${cls.endTime || ''}`.trim(),
    weekLabel: `${Number(fm)}/${Number(fd)}~${Number(tm)}/${Number(td)}`,
    students: studs.map((s, i) => {
      const att = live(db.attendance).filter((a) => a.studentId === s.id && a.classId === cls.id && a.date >= from && a.date <= to);
      const late = att.filter((a) => a.status === 'late').length;
      const absent = att.filter((a) => a.status === 'absent');
      const attended = att.length - absent.length;
      let attendance = att.length ? `${att.length}회 중 ${attended}회 출석` : '기록 없음';
      if (late) attendance += `, ${late}회 지각`;
      if (absent.length) attendance += `, ${absent.length}회 결석${absent.some((a) => a.note) ? `(${absent.map((a) => a.note).filter(Boolean).join(', ')})` : ''}`;

      let homework = '기록 없음';
      if (hws.length) {
        const checks = hws.map((h) => ({ h, st: live(db.homeworkChecks).find((c) => c.homeworkId === h.id && c.studentId === s.id)?.status }));
        const done = checks.filter((c) => c.st === 'done').length;
        const part = checks.filter((c) => c.st === 'partial');
        const miss = checks.filter((c) => c.st === 'missing');
        homework = `${hws.length}개 중 ${done}개 완료`;
        if (part.length) homework += `, 일부 수행: ${part.map((c) => c.h.title).join(', ')}`;
        if (miss.length) homework += `, 미제출: ${miss.map((c) => c.h.title).join(', ')}`;
      }

      const examParts = [];
      for (const t of tests) {
        const sc = live(db.wordScores).find((x) => x.testId === t.id && x.studentId === s.id);
        if (!sc || sc.correct == null) continue;
        const rate = pct(sc.correct, t.total);
        let line = `${t.title} ${sc.correct}/${t.total}`;
        if (rate < th) line += sc.retestPassed ? ' (재시험 통과)' : ' (재시험 대상)';
        examParts.push(line);
      }
      return {
        id: s.id,
        tempCode: `STD-${String(i + 1).padStart(2, '0')}`,
        name: s.name,
        attendance,
        homework,
        exam: examParts.join(', ') || '기록 없음',
        teacherMemo: '',
      };
    }),
  };
}

export { canSeeClass };
