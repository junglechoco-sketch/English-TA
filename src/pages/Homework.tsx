import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, canManage, prettyDate, shiftDate } from '../lib/api';
import { ClassPicker, Field, Modal, PageHead, useApp, useClassChoice } from '../Shell';
import { Empty } from './Dashboard';

type St = 'done' | 'partial' | 'missing' | '';
interface Stats { students: number; done: number; partial: number; missing: number; unchecked: number; rate: number }
interface Hw { id: string; classId: string; title: string; assignedDate: string; dueDate: string; stats: Stats }
interface Detail { homework: Hw; className: string; students: { id: string; name: string }[]; checks: Record<string, St>; stats: Stats }

const OPTS: { v: Exclude<St, ''>; label: string }[] = [
  { v: 'done', label: '완료' },
  { v: 'partial', label: '일부' },
  { v: 'missing', label: '미제출' },
];

export function HomeworkPage() {
  const { meta, notify } = useApp();
  const [classId, setClassId] = useClassChoice();
  const [list, setList] = useState<Hw[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<null | { id?: string; title: string; assignedDate: string; dueDate: string }>(null);
  const manage = canManage(meta.user);

  const load = useCallback(async () => {
    if (!classId) return;
    try {
      setList(await api<Hw[]>(`/homework?classId=${classId}`));
    } catch (e) {
      notify(e instanceof Error ? e.message : '숙제를 불러오지 못했어요.', 'error');
    }
  }, [classId, notify]);

  useEffect(() => {
    setList(null);
    setOpenId(null);
    void load();
  }, [load]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    try {
      const h = await api<Hw>(form.id ? `/homework/${form.id}` : '/homework', { method: form.id ? 'PUT' : 'POST', body: { ...form, classId } });
      notify(form.id ? '숙제를 고쳤어요.' : '숙제를 등록했어요.');
      setForm(null);
      await load();
      if (!form.id) setOpenId(null);
      else setOpenId(h.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장하지 못했어요.', 'error');
    }
  };

  return (
    <>
      <PageHead
        title="숙제"
        desc="숙제를 등록하고 마감일에 학생별로 완료·일부·미제출을 체크하세요."
        actions={manage && <button className="btn btn-primary" onClick={() => setForm({ title: '', assignedDate: meta.today, dueDate: shiftDate(meta.today, 2) })}>+ 숙제 등록</button>}
      />
      <div className="eta-card eta-toolbar"><ClassPicker value={classId} onChange={setClassId} /></div>

      {openId ? (
        <HwDetail id={openId} onBack={() => { setOpenId(null); void load(); }} onEdit={(h) => setForm({ id: h.id, title: h.title, assignedDate: h.assignedDate, dueDate: h.dueDate })} />
      ) : (
        <div className="eta-card">
          {!list ? (
            <p className="eta-muted">불러오는 중…</p>
          ) : list.length === 0 ? (
            <Empty text={manage ? '아직 숙제가 없어요. "숙제 등록"으로 시작하세요.' : '아직 등록된 숙제가 없어요.'} />
          ) : (
            <div className="eta-table-scroll">
              <table className="eta-table">
                <thead>
                  <tr><th>마감</th><th>숙제</th><th>내준 날</th><th className="r">완료</th><th className="r">일부</th><th className="r">미제출</th><th className="r">미확인</th><th className="r">수행률</th></tr>
                </thead>
                <tbody>
                  {list.map((h) => {
                    const overdue = h.dueDate <= meta.today && h.stats.unchecked > 0;
                    return (
                      <tr key={h.id} className="eta-click" onClick={() => setOpenId(h.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpenId(h.id)}>
                        <td className="nowrap">{prettyDate(h.dueDate)}</td>
                        <td><strong>{h.title}</strong></td>
                        <td className="nowrap eta-muted">{prettyDate(h.assignedDate)}</td>
                        <td className="r">{h.stats.done}</td>
                        <td className="r">{h.stats.partial}</td>
                        <td className="r">{h.stats.missing ? <span className="eta-chip chip-bad">{h.stats.missing}</span> : 0}</td>
                        <td className="r">{h.stats.unchecked ? <span className={`eta-chip ${overdue ? 'chip-warn' : ''}`}>{h.stats.unchecked}</span> : 0}</td>
                        <td className="r">{h.stats.students ? `${h.stats.rate}%` : '–'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {form && (
        <Modal title={form.id ? '숙제 수정' : '숙제 등록'} onClose={() => setForm(null)}>
          <form className="eta-form" onSubmit={submit}>
            <Field label="반"><input value={meta.classes.find((c) => c.id === classId)?.name || ''} disabled /></Field>
            <Field label="숙제 내용"><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="예: 워크북 3과 + 단어 0031–0060 쓰기" required autoFocus /></Field>
            <div className="eta-form-row">
              <Field label="내준 날짜"><input type="date" value={form.assignedDate} onChange={(e) => setForm({ ...form, assignedDate: e.target.value })} required /></Field>
              <Field label="마감 날짜"><input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} required /></Field>
            </div>
            <div className="eta-form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>취소</button>
              <button className="btn btn-primary">저장</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

function HwDetail({ id, onBack, onEdit }: { id: string; onBack: () => void; onEdit: (h: Hw) => void }) {
  const { meta, notify } = useApp();
  const [d, setD] = useState<Detail | null>(null);
  const [vals, setVals] = useState<Record<string, St>>({});
  const [saving, setSaving] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  const load = useCallback(async () => {
    const r = await api<Detail>(`/homework/${id}`);
    setD(r);
    setVals(r.checks);
  }, [id]);

  useEffect(() => {
    load().catch((e) => notify(e instanceof Error ? e.message : '숙제를 불러오지 못했어요.', 'error'));
  }, [load, notify]);

  const dirty = useMemo(() => !!d && d.students.some((s) => (d.checks[s.id] || '') !== (vals[s.id] || '')), [d, vals]);

  if (!d) return <div className="eta-card eta-muted">불러오는 중…</div>;

  const toggle = (sid: string, v: St) => setVals((p) => ({ ...p, [sid]: p[sid] === v ? '' : v }));
  const allDone = () => setVals((p) => {
    const n = { ...p };
    for (const s of d.students) if (!n[s.id]) n[s.id] = 'done';
    return n;
  });
  const save = async () => {
    setSaving(true);
    try {
      await api(`/homework/${id}/checks`, { method: 'PUT', body: { checks: d.students.map((s) => ({ studentId: s.id, status: vals[s.id] || '' })) } });
      notify('숙제 확인을 저장했어요.');
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '저장하지 못했어요.', 'error');
    } finally {
      setSaving(false);
    }
  };
  const del = async () => {
    try {
      await api(`/homework/${id}`, { method: 'DELETE' });
      notify('숙제를 숨겼어요. (기록은 보관돼요)');
      onBack();
    } catch (e) {
      notify(e instanceof Error ? e.message : '실패했어요.', 'error');
    }
  };
  const missing = d.students.filter((s) => vals[s.id] === 'missing' || vals[s.id] === 'partial');

  return (
    <div className="eta-card">
      <div className="eta-card-head eta-wrap">
        <div>
          <button className="eta-link" onClick={onBack}>← 숙제 목록</button>
          <h3 className="eta-detail-title">{d.homework.title}</h3>
          <p className="eta-muted eta-small">{d.className} · {prettyDate(d.homework.assignedDate)} 내줌 · {prettyDate(d.homework.dueDate)} 마감</p>
        </div>
        <div className="eta-actions">
          <button className="btn btn-ghost btn-sm" onClick={allDone}>미확인 모두 완료</button>
          {canManage(meta.user) && <button className="btn btn-ghost btn-sm" onClick={() => onEdit(d.homework)}>수정</button>}
          {canManage(meta.user) && (confirmDel ? (
            <>
              <button className="btn btn-outline btn-sm" onClick={() => void del()}>숨기기 확인</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(false)}>취소</button>
            </>
          ) : (
            <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(true)}>숨기기</button>
          ))}
        </div>
      </div>
      <ul className="eta-att-list">
        {d.students.map((s) => (
          <li key={s.id} className="eta-att-row">
            <div className="eta-att-name"><strong>{s.name}</strong></div>
            <div className="eta-att-btns" role="group" aria-label={`${s.name} 숙제`}>
              {OPTS.map((o) => (
                <button key={o.v} type="button" className={`eta-att-btn hw-${o.v} ${vals[s.id] === o.v ? 'is-on' : ''}`} aria-pressed={vals[s.id] === o.v} onClick={() => toggle(s.id, o.v)}>{o.label}</button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {missing.length > 0 && (
        <p className="eta-note eta-small"><strong>미제출·일부:</strong> {missing.map((s) => s.name).join(', ')}</p>
      )}
      <div className="eta-sticky-save">
        <span className="eta-muted eta-small">{dirty ? '저장하지 않은 변경이 있어요.' : '모두 저장됨'}</span>
        <button className="btn btn-primary" disabled={!dirty || saving} onClick={() => void save()}>{saving ? '저장 중…' : '확인 저장'}</button>
      </div>
    </div>
  );
}
