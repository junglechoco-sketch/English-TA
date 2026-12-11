import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, canManage, type Student } from '../lib/api';
import { ClassPicker, Field, Modal, PageHead, useApp, useClassChoice } from '../Shell';
import { Empty } from './Dashboard';

type Form = Omit<Student, 'id' | 'status'> & { id?: string };

const blank = (classId: string): Form => ({ name: '', school: '', grade: '', classId, phone: '', parentName: '', parentPhone: '', memo: '' });
const GRADES = ['초6', '중1', '중2', '중3', '고1', '고2', '고3'];

export function StudentsPage() {
  const { meta, notify, reloadMeta } = useApp();
  const [classId, setClassId] = useClassChoice(true);
  const [q, setQ] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [list, setList] = useState<Student[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const manage = canManage(meta.user);
  const isAssistant = meta.user.role === 'assistant';
  const className = (id: string) => meta.classes.find((c) => c.id === id)?.name || '–';

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (classId) p.set('classId', classId);
    if (q.trim()) p.set('q', q.trim());
    if (showHidden) p.set('includeHidden', '1');
    try {
      setList(await api<Student[]>(`/students?${p}`));
    } catch (e) {
      notify(e instanceof Error ? e.message : '학생 목록을 불러오지 못했어요.', 'error');
    }
  }, [classId, q, showHidden, notify]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    try {
      const { id, ...body } = form;
      await api(id ? `/students/${id}` : '/students', { method: id ? 'PUT' : 'POST', body });
      notify(id ? `${form.name} 학생 정보를 고쳤어요.` : `${form.name} 학생을 등록했어요.`);
      setForm(null);
      await Promise.all([load(), reloadMeta()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장하지 못했어요.', 'error');
    }
  };

  const setHidden = async (s: Student, hide: boolean) => {
    try {
      await api(`/students/${s.id}/${hide ? 'hide' : 'restore'}`, { method: 'POST' });
      notify(hide ? `${s.name} 학생을 퇴원 처리(숨김)했어요. 기록은 보관돼요.` : `${s.name} 학생을 다시 재원으로 돌렸어요.`);
      setForm(null);
      await Promise.all([load(), reloadMeta()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : '실패했어요.', 'error');
    }
  };

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setForm((f) => (f ? { ...f, [k]: e.target.value } : f));

  return (
    <>
      <PageHead
        title="학생"
        desc={isAssistant ? '조교 계정은 학생 연락처를 볼 수 없어요.' : '학생을 누르면 정보를 고칠 수 있어요. 퇴원 학생은 숨김 처리되고 기록은 남아요.'}
        actions={manage && meta.classes.length > 0 && <button className="btn btn-primary" onClick={() => setForm(blank(classId || meta.classes[0].id))}>+ 학생 등록</button>}
      />
      <div className="eta-card eta-toolbar">
        <ClassPicker value={classId} onChange={setClassId} allowAll />
        <div className="eta-filter-row">
          <input className="eta-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름·학교·학년 검색" aria-label="학생 검색" />
          <label className="eta-check"><input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> 퇴원(숨김) 포함</label>
        </div>
      </div>
      <div className="eta-card">
        {!list ? (
          <p className="eta-muted">불러오는 중…</p>
        ) : list.length === 0 ? (
          <Empty text={q ? '검색 결과가 없어요.' : '학생이 없어요.'} />
        ) : (
          <div className="eta-table-scroll">
            <table className="eta-table eta-stack">
              <thead>
                <tr><th>이름</th><th>반</th><th>학교</th><th>학년</th>{!isAssistant && <th>학부모 연락처</th>}<th>메모</th></tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id} className={`${manage ? 'eta-click' : ''} ${s.status === 'hidden' ? 'is-hidden' : ''}`} tabIndex={manage ? 0 : undefined} onClick={() => manage && setForm({ ...blank(s.classId), ...s })} onKeyDown={(e) => manage && e.key === 'Enter' && setForm({ ...blank(s.classId), ...s })}>
                    <td data-l="이름"><strong>{s.name}</strong>{s.status === 'hidden' && <span className="eta-chip">퇴원</span>}</td>
                    <td data-l="반">{className(s.classId)}</td>
                    <td data-l="학교">{s.school}</td>
                    <td data-l="학년">{s.grade}</td>
                    {!isAssistant && <td data-l="학부모" className="nowrap">{[s.parentName, s.parentPhone].filter(Boolean).join(' ')}</td>}
                    <td data-l="메모" className="eta-muted eta-clip">{s.memo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="eta-muted eta-small eta-note">총 {list?.length ?? 0}명</p>
      </div>

      {form && (
        <Modal title={form.id ? `${form.name} 학생 정보` : '학생 등록'} onClose={() => setForm(null)}>
          <form className="eta-form" onSubmit={submit}>
            <div className="eta-form-row">
              <Field label="이름"><input value={form.name} onChange={set('name')} required autoFocus /></Field>
              <Field label="반">
                <select value={form.classId} onChange={set('classId')} required>
                  {meta.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
            </div>
            <div className="eta-form-row">
              <Field label="학교"><input value={form.school} onChange={set('school')} placeholder="예: 구산중" /></Field>
              <Field label="학년">
                <select value={form.grade} onChange={set('grade')}>
                  <option value="">선택</option>
                  {GRADES.map((g) => <option key={g}>{g}</option>)}
                </select>
              </Field>
            </div>
            <div className="eta-form-row">
              <Field label="학부모 이름"><input value={form.parentName || ''} onChange={set('parentName')} /></Field>
              <Field label="학부모 연락처"><input value={form.parentPhone || ''} onChange={set('parentPhone')} inputMode="tel" placeholder="010-0000-0000" /></Field>
            </div>
            <Field label="학생 연락처"><input value={form.phone || ''} onChange={set('phone')} inputMode="tel" /></Field>
            <Field label="메모" hint="상담 내용, 특이사항 등"><textarea value={form.memo} onChange={set('memo')} rows={3} /></Field>
            <div className="eta-form-actions">
              {form.id && (() => {
                const cur = list?.find((s) => s.id === form.id);
                return cur ? (
                  <button type="button" className="btn btn-ghost eta-left" onClick={() => void setHidden(cur, cur.status !== 'hidden')}>
                    {cur.status === 'hidden' ? '재원으로 복구' : '퇴원 처리(숨김)'}
                  </button>
                ) : null;
              })()}
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>취소</button>
              <button className="btn btn-primary">저장</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
