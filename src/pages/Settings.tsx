import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, DAY_NAMES, scheduleText, type ClassInfo, type Role, type User } from '../lib/api';
import { Field, Modal, PageHead, useApp } from '../Shell';
import { Panel } from './Dashboard';

type Tab = 'classes' | 'staff' | 'general' | 'backup' | 'audit';
const TABS: { id: Tab; label: string }[] = [
  { id: 'classes', label: '반 관리' },
  { id: 'staff', label: '직원 계정' },
  { id: 'general', label: '기본 설정' },
  { id: 'backup', label: '백업·복원' },
  { id: 'audit', label: '변경 기록' },
];

export function SettingsPage() {
  const [tab, setTab] = useState<Tab>('classes');
  return (
    <>
      <PageHead title="설정" desc="원장 계정에서만 보이는 메뉴예요." actions={
        <div className="eta-seg eta-seg-wrap">
          {TABS.map((t) => <button key={t.id} className={tab === t.id ? 'is-on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>)}
        </div>
      } />
      {tab === 'classes' && <ClassesTab />}
      {tab === 'staff' && <StaffTab />}
      {tab === 'general' && <GeneralTab />}
      {tab === 'backup' && <BackupTab />}
      {tab === 'audit' && <AuditTab />}
    </>
  );
}

type ClassForm = Omit<ClassInfo, 'id' | 'studentCount'> & { id?: string };

function ClassesTab() {
  const { meta, notify, reloadMeta } = useApp();
  const [form, setForm] = useState<ClassForm | null>(null);
  const teachers = meta.staff.filter((u) => u.role === 'teacher' && u.active);
  const assistants = meta.staff.filter((u) => u.role === 'assistant' && u.active);
  const nameOf = (id: string | null) => meta.staff.find((u) => u.id === id)?.name;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    try {
      const { id, ...body } = form;
      await api(id ? `/classes/${id}` : '/classes', { method: id ? 'PUT' : 'POST', body });
      notify(id ? '반 정보를 고쳤어요.' : '반을 만들었어요.');
      setForm(null);
      await reloadMeta();
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장하지 못했어요.', 'error');
    }
  };
  const hide = async (id: string) => {
    try {
      await api(`/classes/${id}`, { method: 'DELETE' });
      notify('반을 숨겼어요.');
      setForm(null);
      await reloadMeta();
    } catch (err) {
      notify(err instanceof Error ? err.message : '실패했어요.', 'error');
    }
  };

  return (
    <Panel title="반 목록" action={<button className="btn btn-primary btn-sm" onClick={() => setForm({ name: '', level: '', days: [], startTime: '', endTime: '', teacherId: null, assistantIds: [] })}>+ 반 만들기</button>}>
      <p className="eta-muted eta-small">강사는 담당으로 지정된 반만, 조교는 배정된 반만 볼 수 있어요.</p>
      <div className="eta-table-scroll">
        <table className="eta-table eta-stack">
          <thead><tr><th>반</th><th>수업 시간</th><th className="r">학생</th><th>담당 강사</th><th>조교</th></tr></thead>
          <tbody>
            {meta.classes.map((c) => (
              <tr key={c.id} className="eta-click" tabIndex={0} onClick={() => setForm({ ...c })} onKeyDown={(e) => e.key === 'Enter' && setForm({ ...c })}>
                <td data-l="반"><strong>{c.name}</strong> <span className="eta-muted eta-small">{c.level}</span></td>
                <td data-l="시간" className="nowrap">{scheduleText(c)}</td>
                <td data-l="학생" className="r">{c.studentCount}</td>
                <td data-l="강사">{nameOf(c.teacherId) || <span className="eta-warn-text">미지정</span>}</td>
                <td data-l="조교">{c.assistantIds.map(nameOf).filter(Boolean).join(', ') || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {form && (
        <Modal title={form.id ? `${form.name} 수정` : '반 만들기'} onClose={() => setForm(null)}>
          <form className="eta-form" onSubmit={submit}>
            <div className="eta-form-row">
              <Field label="반 이름"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus /></Field>
              <Field label="수준·과정"><input value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} placeholder="예: 중2 · 내신" /></Field>
            </div>
            <Field label="수업 요일">
              <div className="eta-days">
                {DAY_NAMES.map((d, i) => (
                  <button type="button" key={d} className={`eta-day ${form.days.includes(i) ? 'is-on' : ''}`} aria-pressed={form.days.includes(i)}
                    onClick={() => setForm({ ...form, days: form.days.includes(i) ? form.days.filter((x) => x !== i) : [...form.days, i].sort() })}>{d}</button>
                ))}
              </div>
            </Field>
            <div className="eta-form-row">
              <Field label="시작"><input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} /></Field>
              <Field label="종료"><input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} /></Field>
            </div>
            <Field label="담당 강사" hint={teachers.length ? undefined : '직원 계정 탭에서 강사 계정을 먼저 만드세요.'}>
              <select value={form.teacherId || ''} onChange={(e) => setForm({ ...form, teacherId: e.target.value || null })}>
                <option value="">미지정 (원장만 봄)</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="조교">
              <div className="eta-days">
                {assistants.length === 0 && <span className="eta-muted eta-small">조교 계정이 없어요.</span>}
                {assistants.map((a) => (
                  <button type="button" key={a.id} className={`eta-day eta-day-wide ${form.assistantIds.includes(a.id) ? 'is-on' : ''}`} aria-pressed={form.assistantIds.includes(a.id)}
                    onClick={() => setForm({ ...form, assistantIds: form.assistantIds.includes(a.id) ? form.assistantIds.filter((x) => x !== a.id) : [...form.assistantIds, a.id] })}>{a.name}</button>
                ))}
              </div>
            </Field>
            <div className="eta-form-actions">
              {form.id && <button type="button" className="btn btn-ghost eta-left" onClick={() => void hide(form.id!)}>반 숨기기</button>}
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>취소</button>
              <button className="btn btn-primary">저장</button>
            </div>
          </form>
        </Modal>
      )}
    </Panel>
  );
}

function StaffTab() {
  const { meta, notify, reloadMeta } = useApp();
  const [form, setForm] = useState<null | { id?: string; name: string; username: string; role: Role; password: string; active: boolean }>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    try {
      if (form.id) {
        await api(`/users/${form.id}`, { method: 'PUT', body: { name: form.name, role: form.role, active: form.active, ...(form.password ? { password: form.password } : {}) } });
        notify(`${form.name} 계정을 고쳤어요.${form.password ? ' 새 비밀번호를 직접 전달해 주세요.' : ''}`);
      } else {
        await api('/users', { method: 'POST', body: form });
        notify(`${form.name} 계정을 만들었어요. 아이디와 비밀번호를 직접 전달해 주세요.`);
      }
      setForm(null);
      await reloadMeta();
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장하지 못했어요.', 'error');
    }
  };

  return (
    <Panel title="직원 계정" action={<button className="btn btn-primary btn-sm" onClick={() => setForm({ name: '', username: '', role: 'teacher', password: '', active: true })}>+ 계정 만들기</button>}>
      <div className="eta-table-scroll">
        <table className="eta-table eta-stack">
          <thead><tr><th>이름</th><th>아이디</th><th>역할</th><th>상태</th></tr></thead>
          <tbody>
            {meta.staff.map((u: User) => (
              <tr key={u.id} className={`eta-click ${u.active ? '' : 'is-hidden'}`} tabIndex={0} onClick={() => setForm({ id: u.id, name: u.name, username: u.username, role: u.role, password: '', active: u.active })} onKeyDown={(e) => e.key === 'Enter' && setForm({ id: u.id, name: u.name, username: u.username, role: u.role, password: '', active: u.active })}>
                <td data-l="이름"><strong>{u.name}</strong>{u.id === meta.user.id && <span className="eta-chip">나</span>}</td>
                <td data-l="아이디">{u.username}</td>
                <td data-l="역할">{u.roleLabel}</td>
                <td data-l="상태">{u.active ? '사용 중' : '중지'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="eta-muted eta-small eta-note">원장: 모든 반·설정 / 강사: 담당 반의 학생·출결·시험·숙제 / 조교: 배정된 반의 출결·시험 점수·숙제 확인 입력 (연락처 열람 불가)</p>
      {form && (
        <Modal title={form.id ? `${form.name} 계정` : '직원 계정 만들기'} onClose={() => setForm(null)}>
          <form className="eta-form" onSubmit={submit}>
            <div className="eta-form-row">
              <Field label="이름"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus /></Field>
              <Field label="역할">
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                  <option value="teacher">강사</option>
                  <option value="assistant">조교</option>
                  <option value="owner">원장</option>
                </select>
              </Field>
            </div>
            <Field label="아이디" hint={form.id ? '아이디는 바꿀 수 없어요.' : '영문 소문자·숫자 3자 이상'}><input value={form.username} disabled={!!form.id} onChange={(e) => setForm({ ...form, username: e.target.value })} required autoComplete="off" /></Field>
            <Field label={form.id ? '새 비밀번호 (바꿀 때만)' : '처음 비밀번호'} hint="6자 이상"><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required={!form.id} minLength={6} autoComplete="new-password" /></Field>
            {form.id && form.id !== meta.user.id && (
              <label className="eta-check"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> 계정 사용 (끄면 로그인할 수 없어요)</label>
            )}
            <div className="eta-form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>취소</button>
              <button className="btn btn-primary">저장</button>
            </div>
          </form>
        </Modal>
      )}
    </Panel>
  );
}

function GeneralTab() {
  const { meta, notify, reloadMeta } = useApp();
  const [th, setTh] = useState(String(meta.settings.retestThreshold));
  const [name, setName] = useState(meta.settings.academyName);
  const [pw, setPw] = useState({ current: '', next: '' });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api('/settings', { method: 'PUT', body: { retestThreshold: Number(th), academyName: name } });
      notify('설정을 저장했어요.');
      await reloadMeta();
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장하지 못했어요.', 'error');
    }
  };
  const changePw = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api('/auth/password', { method: 'POST', body: pw });
      setPw({ current: '', next: '' });
      notify('비밀번호를 바꿨어요.');
    } catch (err) {
      notify(err instanceof Error ? err.message : '실패했어요.', 'error');
    }
  };

  return (
    <div className="eta-grid-2">
      <Panel title="학원 기본 설정">
        <form className="eta-form" onSubmit={save}>
          <Field label="학원 이름"><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
          <Field label="재시험 기준 (%)" hint="정답률이 이 값보다 낮으면 재시험 대상으로 표시돼요."><input type="number" min={1} max={100} value={th} onChange={(e) => setTh(e.target.value)} required /></Field>
          <div className="eta-form-actions"><button className="btn btn-primary">저장</button></div>
        </form>
      </Panel>
      <Panel title="내 비밀번호 바꾸기">
        <form className="eta-form" onSubmit={changePw}>
          <Field label="현재 비밀번호"><input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required autoComplete="current-password" /></Field>
          <Field label="새 비밀번호" hint="6자 이상"><input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required minLength={6} autoComplete="new-password" /></Field>
          <div className="eta-form-actions"><button className="btn btn-primary">변경</button></div>
        </form>
      </Panel>
    </div>
  );
}

function BackupTab() {
  const { notify, reloadMeta } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [confirm, setConfirm] = useState<'' | 'restore' | 'sample'>('');

  const restore = async () => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      await api('/restore', { method: 'POST', body: data });
      notify('백업 파일로 복원했어요.');
      setConfirm('');
      setFile(null);
      await reloadMeta();
    } catch (err) {
      notify(err instanceof Error ? err.message : '복원하지 못했어요.', 'error');
    }
  };
  const clearSample = async () => {
    try {
      await api('/sample/clear', { method: 'POST' });
      notify('샘플(가상) 반·학생·기록을 지웠어요.');
      setConfirm('');
      await reloadMeta();
    } catch (err) {
      notify(err instanceof Error ? err.message : '실패했어요.', 'error');
    }
  };

  return (
    <div className="eta-grid-2">
      <Panel title="백업">
        <p className="eta-muted">모든 데이터는 이 컴퓨터의 <code>data/db.json</code>에 저장되고, 하루에 한 번 <code>data/backups/</code>에 자동 백업돼요 (최근 14일 보관).</p>
        <p className="eta-muted">다른 곳에 보관할 파일이 필요하면 내려받으세요. 학생 개인정보가 들어 있으니 안전한 곳에 두세요.</p>
        <a className="btn btn-primary" href="/api/v1/backup" download>백업 파일 내려받기</a>
      </Panel>
      <Panel title="복원">
        <p className="eta-muted">백업 파일(.json)을 고르면 <strong>지금 데이터 전체가 그 파일 내용으로 바뀌어요.</strong> 복원 전 상태는 오늘 자동 백업에 남아 있어요.</p>
        <input type="file" accept="application/json,.json" onChange={(e) => { setFile(e.target.files?.[0] || null); setConfirm(''); }} />
        {file && (confirm === 'restore' ? (
          <div className="eta-confirm">
            <span>정말 <strong>{file.name}</strong>로 바꿀까요?</span>
            <button className="btn btn-outline btn-sm" onClick={() => void restore()}>복원</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setConfirm('')}>취소</button>
          </div>
        ) : (
          <button className="btn btn-ghost" onClick={() => setConfirm('restore')}>이 파일로 복원…</button>
        ))}
      </Panel>
      <Panel title="샘플 데이터 지우기">
        <p className="eta-muted">처음 실행 때 들어간 가상 반 3개·학생 15명과 그 기록을 지워요. 실제 학생을 등록하기 전에 한 번 실행하세요. 직접 만든 반·학생은 남아요.</p>
        {confirm === 'sample' ? (
          <div className="eta-confirm">
            <span>가상 데이터를 지울까요?</span>
            <button className="btn btn-outline btn-sm" onClick={() => void clearSample()}>지우기</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setConfirm('')}>취소</button>
          </div>
        ) : (
          <button className="btn btn-ghost" onClick={() => setConfirm('sample')}>샘플 데이터 지우기…</button>
        )}
      </Panel>
    </div>
  );
}

interface Log { id: string; at: string; userName: string; action: string; entity: string; detail: string }
const ACTION: Record<string, string> = { create: '등록', update: '수정', save: '저장', hide: '숨김', restore: '복구', delete: '삭제', backup: '백업' };
const ENTITY: Record<string, string> = { user: '계정', class: '반', student: '학생', attendance: '출결', wordTest: '단어 시험', wordScores: '시험 점수', homework: '숙제', homeworkChecks: '숙제 확인', settings: '설정', db: '데이터', sample: '샘플' };

function AuditTab() {
  const [logs, setLogs] = useState<Log[] | null>(null);
  const load = useCallback(() => api<Log[]>('/audit').then(setLogs).catch(() => setLogs([])), []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <Panel title="최근 변경 기록 (200건)" action={<button className="btn btn-ghost btn-sm" onClick={() => void load()}>새로고침</button>}>
      {!logs ? <p className="eta-muted">불러오는 중…</p> : (
        <div className="eta-table-scroll">
          <table className="eta-table eta-stack">
            <thead><tr><th>시각</th><th>사용자</th><th>작업</th><th>내용</th></tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td data-l="시각" className="nowrap">{new Date(l.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                  <td data-l="사용자">{l.userName}</td>
                  <td data-l="작업" className="nowrap">{ENTITY[l.entity] || l.entity} {ACTION[l.action] || l.action}</td>
                  <td data-l="내용">{l.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
