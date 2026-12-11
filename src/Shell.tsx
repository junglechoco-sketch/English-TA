import { createContext, useCallback, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import './App.css';
import './admin.css';
import { MasterCrestIcon, CheckIcon, AlertIcon } from './components/Icons';
import { api, ApiError, type Meta, type User } from './lib/api';
import { DashboardPage } from './pages/Dashboard';
import { StudentsPage } from './pages/Students';
import { AttendancePage } from './pages/Attendance';
import { WordTestsPage } from './pages/WordTests';
import { HomeworkPage } from './pages/Homework';
import { SettingsPage } from './pages/Settings';
import { FeedbackPage } from './pages/Feedback';

interface AppCtx {
  meta: Meta;
  reloadMeta: () => Promise<void>;
  notify: (msg: string, kind?: 'ok' | 'error') => void;
  go: (route: string) => void;
}

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppCtx missing');
  return v;
}

const ROUTES: { id: string; label: string; ownerOnly?: boolean }[] = [
  { id: 'dashboard', label: '대시보드' },
  { id: 'attendance', label: '출결' },
  { id: 'word-tests', label: '단어 시험' },
  { id: 'homework', label: '숙제' },
  { id: 'students', label: '학생' },
  { id: 'feedback', label: '학부모 피드백' },
  { id: 'settings', label: '설정' },
];

function readRoute(): string {
  const h = window.location.hash.replace('#', '').split('/')[0];
  return ROUTES.some((r) => r.id === h) ? h : 'dashboard';
}

export function Shell() {
  const [state, setState] = useState<'loading' | 'setup' | 'login' | 'ready' | 'offline'>('loading');
  const [bootError, setBootError] = useState('');
  const [academyName, setAcademyName] = useState('더 마스터 영어학원');
  const [meta, setMeta] = useState<Meta | null>(null);
  const [route, setRoute] = useState(readRoute);
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);

  const notify = useCallback((msg: string, kind: 'ok' | 'error' = 'ok') => setToast({ msg, kind }), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 5000 : 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const reloadMeta = useCallback(async () => {
    const m = await api<Meta>('/meta');
    setMeta(m);
  }, []);

  const boot = useCallback(async () => {
    try {
      const me = await api<{ user: User | null; needsSetup: boolean; academyName: string }>('/auth/me');
      setAcademyName(me.academyName || '더 마스터 영어학원');
      if (me.needsSetup) return setState('setup');
      if (!me.user) return setState('login');
      await reloadMeta();
      setState('ready');
    } catch (e) {
      setBootError(e instanceof ApiError ? e.message : '');
      setState('offline');
    }
  }, [reloadMeta]);

  useEffect(() => {
    void boot();
    const onHash = () => setRoute(readRoute());
    const onUnauth = () => setState((s) => (s === 'ready' ? 'login' : s));
    window.addEventListener('hashchange', onHash);
    window.addEventListener('eta:unauthorized', onUnauth);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('eta:unauthorized', onUnauth);
    };
  }, [boot]);

  const go = useCallback((r: string) => {
    window.location.hash = r;
  }, []);

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setMeta(null);
    setState('login');
  };

  if (state === 'loading') return <div className="eta-center">불러오는 중…</div>;
  if (state === 'offline')
    return (
      <div className="eta-center">
        <div className="eta-auth-card">
          <h2>{bootError ? '서버 설정을 확인해 주세요' : '서버에 연결할 수 없어요'}</h2>
          <p className="eta-muted">
            {bootError || (
              <>내 컴퓨터라면 터미널에서 <code>npm run dev</code>가 실행 중인지, Vercel이라면 배포가 끝났는지 확인한 뒤 새로고침하세요.</>
            )}
          </p>
          <button className="btn btn-primary" onClick={() => void boot()}>다시 시도</button>
        </div>
      </div>
    );
  if (state === 'setup' || state === 'login')
    return <AuthScreen mode={state} academyName={academyName} onDone={() => void boot()} />;
  if (!meta) return null;

  const routes = ROUTES.filter((r) => !(r.id === 'settings' && meta.user.role !== 'owner'));
  const current = routes.some((r) => r.id === route) ? route : 'dashboard';

  return (
    <Ctx.Provider value={{ meta, reloadMeta, notify, go }}>
      <div className="app-shell">
        <header className="top-header">
          <div className="top-header-inner eta-header-inner">
            <div className="brand-block">
              <div className="brand-logo" aria-hidden="true">
                <MasterCrestIcon className="brand-logo-icon" />
              </div>
              <div>
                <span className="brand-eyebrow">THE MASTER AUTO ASSISTANT</span>
                <h1 className="brand-title eta-brand-title">{meta.settings.academyName}</h1>
              </div>
            </div>
            <div className="eta-user">
              <span className="eta-user-name">
                {meta.user.name} <span className="eta-role">{meta.user.roleLabel}</span>
              </span>
              <button className="btn btn-header-ghost btn-sm" onClick={() => void logout()}>로그아웃</button>
            </div>
          </div>
          <nav className="eta-nav" aria-label="메뉴">
            <div className="eta-nav-inner">
              {routes.map((r) => (
                <a key={r.id} href={`#${r.id}`} className={`eta-nav-link ${current === r.id ? 'is-active' : ''}`} aria-current={current === r.id ? 'page' : undefined}>
                  {r.label}
                </a>
              ))}
            </div>
          </nav>
          <div className="header-gold-hairline" />
        </header>

        {meta.classes.length === 0 && meta.user.role !== 'owner' ? (
          <main className="eta-main">
            <div className="eta-card eta-empty">
              <AlertIcon className="eta-empty-icon" />
              <h2>아직 담당 반이 없어요</h2>
              <p className="eta-muted">원장님이 설정 → 반 관리에서 {meta.user.name}님을 반에 지정하면 학생과 기록이 보여요.</p>
            </div>
          </main>
        ) : (
          <main className="eta-main">
            {current === 'dashboard' && <DashboardPage />}
            {current === 'attendance' && <AttendancePage />}
            {current === 'word-tests' && <WordTestsPage />}
            {current === 'homework' && <HomeworkPage />}
            {current === 'students' && <StudentsPage />}
            {current === 'feedback' && <FeedbackPage />}
            {current === 'settings' && <SettingsPage />}
          </main>
        )}

        {toast && (
          <div className={`toast-banner ${toast.kind === 'error' ? 'eta-toast-error' : ''}`} role="status" aria-live="polite">
            {toast.kind === 'error' ? <AlertIcon className="toast-icon" /> : <CheckIcon className="toast-icon" />}
            <span>{toast.msg}</span>
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}

function AuthScreen({ mode, academyName, onDone }: { mode: 'setup' | 'login'; academyName: string; onDone: () => void }) {
  const [form, setForm] = useState({ name: '', username: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'setup' && form.password !== form.confirm) return setError('비밀번호 확인이 일치하지 않아요.');
    setBusy(true);
    try {
      await api(mode === 'setup' ? '/auth/setup' : '/auth/login', {
        method: 'POST',
        body: mode === 'setup' ? { name: form.name, username: form.username, password: form.password } : { username: form.username, password: form.password },
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : '실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="eta-auth-wrap">
      <form className="eta-auth-card" onSubmit={submit}>
        <div className="eta-auth-brand">
          <div className="brand-logo" aria-hidden="true">
            <MasterCrestIcon className="brand-logo-icon" />
          </div>
          <div>
            <span className="eta-kicker">THE MASTER AUTO ASSISTANT</span>
            <h1>{academyName}</h1>
          </div>
        </div>
        {mode === 'setup' ? (
          <>
            <h2>처음 오셨네요. 원장 계정을 만들어 주세요</h2>
            <p className="eta-muted">이 계정으로 강사·조교 계정을 만들고 반을 배정해요. 비밀번호는 이 컴퓨터에 암호화되어 저장돼요.</p>
            <Field label="이름"><input value={form.name} onChange={set('name')} placeholder="홍길동" required autoComplete="name" /></Field>
          </>
        ) : (
          <h2>로그인</h2>
        )}
        <Field label="아이디"><input value={form.username} onChange={set('username')} placeholder="영문 소문자·숫자" required autoComplete="username" /></Field>
        <Field label="비밀번호"><input type="password" value={form.password} onChange={set('password')} required minLength={mode === 'setup' ? 6 : undefined} autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} /></Field>
        {mode === 'setup' && (
          <Field label="비밀번호 확인"><input type="password" value={form.confirm} onChange={set('confirm')} required autoComplete="new-password" /></Field>
        )}
        {error && <p className="eta-error" role="alert">{error}</p>}
        <button className="btn btn-primary eta-block" disabled={busy}>{busy ? '처리 중…' : mode === 'setup' ? '원장 계정 만들기' : '로그인'}</button>
        {mode === 'login' && <p className="eta-muted eta-small">계정이 없거나 비밀번호를 잊었다면 원장님께 요청하세요.</p>}
      </form>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="eta-field">
      <span className="eta-field-label">{label}</span>
      {children}
      {hint && <span className="eta-field-hint">{hint}</span>}
    </label>
  );
}

export function ClassPicker({ value, onChange, allowAll = false }: { value: string; onChange: (id: string) => void; allowAll?: boolean }) {
  const { meta } = useApp();
  return (
    <div className="class-tabs eta-class-tabs" role="tablist" aria-label="반 선택">
      {allowAll && (
        <button type="button" role="tab" aria-selected={value === ''} className={`class-tab ${value === '' ? 'class-tab-active' : ''}`} onClick={() => onChange('')}>
          <span>전체</span>
        </button>
      )}
      {meta.classes.map((c) => (
        <button key={c.id} type="button" role="tab" aria-selected={value === c.id} className={`class-tab ${value === c.id ? 'class-tab-active' : ''}`} onClick={() => onChange(c.id)}>
          <span>{c.name}</span>
          <span className="class-tab-count">{c.studentCount ?? 0}명</span>
        </button>
      ))}
    </div>
  );
}

export function PageHead({ title, desc, actions }: { title: string; desc?: string; actions?: ReactNode }) {
  return (
    <div className="eta-page-head">
      <div>
        <h2 className="eta-page-title">{title}</h2>
        {desc && <p className="eta-muted">{desc}</p>}
      </div>
      {actions && <div className="eta-actions">{actions}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="eta-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="eta-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="eta-modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// 페이지 간에 마지막으로 고른 반을 기억
export function useClassChoice(allowAll = false): [string, (id: string) => void] {
  const { meta } = useApp();
  const [id, setId] = useState<string>(() => {
    let saved = '';
    try {
      saved = sessionStorage.getItem('eta.class') || '';
    } catch {
      saved = '';
    }
    if (saved === '' && allowAll) return '';
    return meta.classes.some((c) => c.id === saved) ? saved : meta.classes[0]?.id || '';
  });
  const set = useCallback((v: string) => {
    setId(v);
    try {
      sessionStorage.setItem('eta.class', v);
    } catch {
      /* 저장 불가 환경은 무시 */
    }
  }, []);
  return [id, set];
}
