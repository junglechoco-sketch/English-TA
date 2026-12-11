// 로컬 JSON 저장소 — 학원 컴퓨터의 data/db.json 에 모든 데이터를 저장합니다.
// 외부 DB 가입 없이 바로 실행되도록 만든 1단계 저장소이며, 나중에 Supabase 등으로 옮길 수 있게
// 컬렉션(테이블) 단위로 구성했습니다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import mockClasses from '../src/data/mockClasses.json' with { type: 'json' };

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const KEEP_BACKUPS = 14;

export const COLLECTIONS = [
  'users',
  'sessions',
  'classes',
  'students',
  'attendance',
  'wordTests',
  'wordScores',
  'homework',
  'homeworkChecks',
  'audit',
];

let cache = null;
let dirty = false;

// ── 온라인 저장소 (Vercel 배포용) ──
// Vercel 프로젝트에 Upstash Redis(Storage 메뉴)를 연결하면 아래 환경 변수가 자동으로 생기고,
// 그때부터 data/db.json 대신 Redis에 저장합니다. 내 컴퓨터에서는 그대로 파일에 저장합니다.
const KV_URL = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
export const usingKv = Boolean(KV_URL && KV_TOKEN);
const ON_VERCEL = Boolean(process.env.VERCEL);
const KV_PREFIX = 'themaster:';
const KV_KEYS = ['settings', ...COLLECTIONS];

async function kvPipeline(commands) {
  const res = await fetch(`${KV_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  if (!res.ok) throw new Error(`온라인 저장소 오류 (${res.status}) — Vercel의 Storage(Upstash Redis) 연결을 확인하세요.`);
  const out = await res.json();
  const failed = out.find((r) => r && r.error);
  if (failed) throw new Error(`온라인 저장소 오류: ${failed.error}`);
  return out.map((r) => r.result);
}

/** 요청마다 처음에 호출: 온라인 모드면 최신 데이터를 다시 읽습니다. */
export async function ready() {
  if (!usingKv) {
    if (ON_VERCEL) {
      throw Object.assign(
        new Error('Vercel에는 파일을 저장할 수 없어요. Vercel 프로젝트 → Storage에서 Upstash Redis를 만들어 이 프로젝트에 연결한 뒤 다시 배포(Redeploy)하세요.'),
        { statusCode: 503 }
      );
    }
    load();
    return;
  }
  const values = await kvPipeline(KV_KEYS.map((k) => ['GET', KV_PREFIX + k]));
  if (values.every((v) => v == null)) {
    cache = emptyDb();
    seedSample(cache);
    dirty = true;
    await flush();
    return;
  }
  const db = emptyDb();
  KV_KEYS.forEach((k, i) => {
    if (values[i] == null) return;
    try {
      const parsed = JSON.parse(values[i]);
      if (k === 'settings') db.settings = { ...db.settings, ...parsed };
      else if (Array.isArray(parsed)) db[k] = parsed;
    } catch {
      /* 깨진 값은 빈 값으로 */
    }
  });
  cache = db;
  dirty = false;
}

/** 요청마다 응답 전에 호출: 바뀐 내용이 있으면 온라인 저장소에 씁니다. */
export async function flush() {
  if (!usingKv || !dirty || !cache) return;
  if (cache.audit.length > 1000) cache.audit.splice(0, cache.audit.length - 1000);
  await kvPipeline(KV_KEYS.map((k) => ['SET', KV_PREFIX + k, JSON.stringify(k === 'settings' ? cache.settings : cache[k])]));
  dirty = false;
}

export function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function localDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function emptyDb() {
  const db = { version: 1, settings: { retestThreshold: 80, academyName: '더 마스터 영어학원' } };
  for (const c of COLLECTIONS) db[c] = [];
  return db;
}

export function load() {
  if (cache) return cache;
  if (usingKv) throw new Error('저장소가 아직 준비되지 않았습니다 (ready() 먼저 호출).');
  if (fs.existsSync(DB_PATH)) {
    try {
      cache = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
      for (const c of COLLECTIONS) if (!Array.isArray(cache[c])) cache[c] = [];
      cache.settings = { ...emptyDb().settings, ...(cache.settings || {}) };
      return cache;
    } catch (err) {
      // 파일이 깨졌을 때 덮어쓰지 않도록 따로 보관
      const broken = DB_PATH.replace('.json', `-broken-${Date.now()}.json`);
      fs.copyFileSync(DB_PATH, broken);
      console.error(`[db] db.json을 읽지 못해 ${broken} 로 보관했습니다:`, err);
    }
  }
  cache = emptyDb();
  seedSample(cache);
  save();
  return cache;
}

function dailyBackup() {
  if (!fs.existsSync(DB_PATH)) return;
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const target = path.join(BACKUP_DIR, `db-${localDate()}.json`);
  if (!fs.existsSync(target)) {
    fs.copyFileSync(DB_PATH, target);
    const files = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => /^db-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort();
    for (const f of files.slice(0, Math.max(0, files.length - KEEP_BACKUPS))) {
      fs.unlinkSync(path.join(BACKUP_DIR, f));
    }
  }
}

export function save() {
  if (usingKv) {
    dirty = true;
    return;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  dailyBackup();
  const tmp = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 1), 'utf8');
  fs.renameSync(tmp, DB_PATH);
}

export function replaceAll(next) {
  const db = emptyDb();
  for (const c of COLLECTIONS) db[c] = Array.isArray(next?.[c]) ? next[c] : [];
  db.settings = { ...db.settings, ...(next?.settings || {}) };
  cache = db;
  dirty = true;
  save();
}

export function audit(user, action, entity, entityId, detail = '') {
  const db = load();
  db.audit.push({
    id: newId('log'),
    at: nowIso(),
    userId: user?.id || null,
    userName: user?.name || '시스템',
    action,
    entity,
    entityId,
    detail,
  });
  if (db.audit.length > 3000) db.audit.splice(0, db.audit.length - 3000);
}

export function stamp(user, record, isNew) {
  const at = nowIso();
  if (isNew) {
    record.createdAt = at;
    record.createdBy = user?.id || null;
  }
  record.updatedAt = at;
  record.updatedBy = user?.id || null;
  return record;
}

// ───────────────────────── 샘플 데이터 ─────────────────────────
// 기존 MVP의 가상 학생 10명 + 기초반 5명을 옮기고, 최근 2주 출결·시험·숙제 기록을 만듭니다.
function seedSample(db) {
  const sys = null;
  const at = nowIso();
  const base = { createdAt: at, createdBy: sys, updatedAt: at, updatedBy: sys, deleted: false, sample: true };
  const classDefs = [
    { src: 'class-middle-a', days: [2, 4], start: '17:00', end: '19:00' },
    { src: 'class-high-b', days: [1, 3, 5], start: '19:30', end: '21:30' },
  ];
  const schools = ['구산중', '연신중', '선일여중', '충암고', '선정고'];
  for (const def of classDefs) {
    const mc = mockClasses.find((c) => c.id === def.src);
    if (!mc) continue;
    const cls = {
      id: def.src,
      name: mc.name,
      level: mc.level,
      days: def.days,
      startTime: def.start,
      endTime: def.end,
      teacherId: null,
      assistantIds: [],
      ...base,
    };
    db.classes.push(cls);
    mc.students.forEach((s, i) => {
      const isHigh = def.src === 'class-high-b';
      db.students.push({
        id: s.id,
        name: s.name,
        school: isHigh ? schools[3 + (i % 2)] : schools[i % 3],
        grade: isHigh ? '고1' : '중2',
        classId: cls.id,
        phone: '',
        parentName: '',
        parentPhone: `010-0000-00${String(10 + db.students.length).padStart(2, '0')}`,
        memo: s.teacherMemo || '',
        status: 'active',
        ...base,
      });
    });
  }
  const cClass = {
    id: 'class-middle-c',
    name: '중등 기초 C반',
    level: '중1 · 단어/기초 문법',
    days: [1, 3],
    startTime: '16:00',
    endTime: '17:30',
    teacherId: null,
    assistantIds: [],
    ...base,
  };
  db.classes.push(cClass);
  ['서지호', '한지아', '오시우', '윤채원', '강예준'].forEach((n, i) => {
    db.students.push({
      id: `stu-c-${i + 1}`,
      name: `${n} (가상)`,
      school: schools[i % 3],
      grade: '중1',
      classId: cClass.id,
      phone: '',
      parentName: '',
      parentPhone: `010-0000-00${String(20 + i).padStart(2, '0')}`,
      memo: '',
      status: 'active',
      ...base,
    });
  });

  // 최근 14일 기록 (결정적 의사난수로 매번 같은 결과)
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const today = new Date();
  for (let back = 14; back >= 0; back--) {
    const d = new Date(today);
    d.setDate(today.getDate() - back);
    const date = localDate(d);
    const dow = d.getDay();
    for (const cls of db.classes) {
      if (!cls.days.includes(dow)) continue;
      const studs = db.students.filter((s) => s.classId === cls.id);
      const isToday = back === 0;
      if (!isToday) {
        for (const s of studs) {
          const r = rnd();
          db.attendance.push({
            id: newId('att'), date, classId: cls.id, studentId: s.id,
            status: r < 0.8 ? 'present' : r < 0.92 ? 'late' : 'absent', note: '', ...base,
          });
        }
      }
      if (back <= 10 && !isToday) {
        const test = {
          id: newId('wt'), classId: cls.id, date,
          title: `Day ${15 - back} 단어 시험`, range: `중학영단어 9000 중급 ${String((14 - back) * 30 + 1).padStart(4, '0')}–${String((15 - back) * 30).padStart(4, '0')}`,
          total: 20, ...base,
        };
        db.wordTests.push(test);
        for (const s of studs) {
          const correct = Math.min(20, Math.max(8, Math.round(15 + rnd() * 6 - (s.id.endsWith('3') ? 4 : 0))));
          db.wordScores.push({ id: newId('ws'), testId: test.id, studentId: s.id, correct, retestPassed: false, ...base });
        }
        const due = new Date(d);
        due.setDate(d.getDate() + 2);
        const hw = { id: newId('hw'), classId: cls.id, title: `워크북 ${15 - back}과 + 단어 쓰기`, assignedDate: date, dueDate: localDate(due), ...base };
        db.homework.push(hw);
        if (due <= today) {
          for (const s of studs) {
            const r = rnd();
            db.homeworkChecks.push({ id: newId('hc'), homeworkId: hw.id, studentId: s.id, status: r < 0.75 ? 'done' : r < 0.87 ? 'partial' : 'missing', ...base });
          }
        }
      }
    }
  }
}

export function clearSample() {
  const db = load();
  const sampleStudents = new Set(db.students.filter((s) => s.sample).map((s) => s.id));
  const sampleClasses = new Set(db.classes.filter((c) => c.sample).map((c) => c.id));
  db.students = db.students.filter((s) => !s.sample);
  db.classes = db.classes.filter((c) => !c.sample);
  db.attendance = db.attendance.filter((a) => !sampleStudents.has(a.studentId));
  const tests = new Set(db.wordTests.filter((t) => sampleClasses.has(t.classId)).map((t) => t.id));
  db.wordTests = db.wordTests.filter((t) => !tests.has(t.id));
  db.wordScores = db.wordScores.filter((s) => !tests.has(s.testId) && !sampleStudents.has(s.studentId));
  const hws = new Set(db.homework.filter((h) => sampleClasses.has(h.classId)).map((h) => h.id));
  db.homework = db.homework.filter((h) => !hws.has(h.id));
  db.homeworkChecks = db.homeworkChecks.filter((c) => !hws.has(c.homeworkId) && !sampleStudents.has(c.studentId));
}
