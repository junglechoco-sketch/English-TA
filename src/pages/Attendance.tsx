import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, prettyDate, shiftDate } from '../lib/api';
import { ClassPicker, PageHead, useApp, useClassChoice } from '../Shell';
import { Empty } from './Dashboard';

type Status = 'present' | 'late' | 'absent' | '';
interface Row { id: string; name: string; school: string; grade: string }
interface Resp { students: Row[]; records: Record<string, { status: Status; note: string }>; scheduled: boolean }
interface History { dates: string[]; students: { id: string; name: string }[]; map: Record<string, Status> }

const OPTIONS: { v: Exclude<Status, ''>; label: string }[] = [
  { v: 'present', label: '출석' },
  { v: 'late', label: '지각' },
  { v: 'absent', label: '결석' },
];
const SHORT: Record<string, string> = { present: '○', late: '△', absent: '✕' };

export function AttendancePage() {
  const { meta, notify } = useApp();
  const [classId, setClassId] = useClassChoice();
  const [date, setDate] = useState(meta.today);
  const [data, setData] = useState<Resp | null>(null);
  const [draft, setDraft] = useState<Record<string, { status: Status; note: string }>>({});
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<'check' | 'history'>('check');
  const [hist, setHist] = useState<History | null>(null);

  const load = useCallback(async () => {
    if (!classId) return;
    setData(null);
    try {
      const r = await api<Resp>(`/attendance?classId=${classId}&date=${date}`);
      setData(r);
      setDraft(r.records);
    } catch (e) {
      notify(e instanceof Error ? e.message : '출결을 불러오지 못했어요.', 'error');
    }
  }, [classId, date, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (view !== 'history' || !classId) return;
    api<History>(`/attendance/history?classId=${classId}&days=35`).then(setHist).catch(() => setHist(null));
  }, [view, classId, data]);

  const dirty = useMemo(() => {
    if (!data) return false;
    const keys = new Set([...Object.keys(draft), ...Object.keys(data.records)]);
    for (const k of keys) {
      const a = draft[k] || { status: '', note: '' };
      const b = data.records[k] || { status: '', note: '' };
      if (a.status !== b.status || (a.note || '') !== (b.note || '')) return true;
    }
    return false;
  }, [draft, data]);

  const counts = useMemo(() => {
    const c = { present: 0, late: 0, absent: 0, none: 0 };
    for (const s of data?.students || []) {
      const st = draft[s.id]?.status;
      if (st === 'present' || st === 'late' || st === 'absent') c[st]++;
      else c.none++;
    }
    return c;
  }, [draft, data]);

  const setStatus = (id: string, status: Status) =>
    setDraft((d) => ({ ...d, [id]: { status: d[id]?.status === status ? '' : status, note: d[id]?.note || '' } }));
  const setNote = (id: string, note: string) => setDraft((d) => ({ ...d, [id]: { status: d[id]?.status || '', note } }));
  const allPresent = () =>
    setDraft((d) => {
      const n = { ...d };
      for (const s of data?.students || []) if (!n[s.id]?.status) n[s.id] = { status: 'present', note: n[s.id]?.note || '' };
      return n;
    });

  const save = async () => {
    if (!data) return;
    setSaving(true);
    try {
      const entries = data.students.map((s) => ({ studentId: s.id, status: draft[s.id]?.status || '', note: draft[s.id]?.note || '' }));
      const r = await api<{ changed: number }>(`/attendance?classId=${classId}&date=${date}`, { method: 'PUT', body: { entries } });
      notify(r.changed ? `출결 ${r.changed}건을 저장했어요.` : '바뀐 내용이 없어요.');
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '저장하지 못했어요.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHead
        title="출결"
        desc="학생마다 출석·지각·결석을 누르고 저장하세요. 같은 버튼을 한 번 더 누르면 취소돼요."
        actions={
          <div className="eta-seg">
            <button className={view === 'check' ? 'is-on' : ''} onClick={() => setView('check')}>출결 체크</button>
            <button className={view === 'history' ? 'is-on' : ''} onClick={() => setView('history')}>최근 기록</button>
          </div>
        }
      />
      <div className="eta-card eta-toolbar">
        <ClassPicker value={classId} onChange={setClassId} />
        {view === 'check' && (
          <div className="eta-date-nav">
            <button className="btn btn-ghost btn-sm" onClick={() => setDate(shiftDate(date, -1))} aria-label="전날">‹</button>
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="날짜" />
            <button className="btn btn-ghost btn-sm" onClick={() => setDate(shiftDate(date, 1))} aria-label="다음날">›</button>
            <span className="eta-muted eta-small">{prettyDate(date)}{data && !data.scheduled ? ' · 정규 수업일 아님' : ''}</span>
          </div>
        )}
      </div>

      {view === 'check' ? (
        !data ? (
          <div className="eta-card eta-muted">불러오는 중…</div>
        ) : data.students.length === 0 ? (
          <div className="eta-card"><Empty text="이 반에 학생이 없어요. 학생 메뉴에서 먼저 등록하세요." /></div>
        ) : (
          <div className="eta-card">
            <div className="eta-card-head">
              <h3>
                출석 {counts.present} · 지각 {counts.late} · 결석 {counts.absent}
                {counts.none ? <span className="eta-warn-text"> · 미체크 {counts.none}</span> : null}
              </h3>
              <button className="btn btn-ghost btn-sm" onClick={allPresent}>미체크 모두 출석</button>
            </div>
            <ul className="eta-att-list">
              {data.students.map((s) => {
                const cur = draft[s.id]?.status || '';
                return (
                  <li key={s.id} className="eta-att-row">
                    <div className="eta-att-name">
                      <strong>{s.name}</strong>
                      <span className="eta-muted eta-small">{[s.school, s.grade].filter(Boolean).join(' ')}</span>
                    </div>
                    <div className="eta-att-btns" role="group" aria-label={`${s.name} 출결`}>
                      {OPTIONS.map((o) => (
                        <button key={o.v} type="button" className={`eta-att-btn att-${o.v} ${cur === o.v ? 'is-on' : ''}`} aria-pressed={cur === o.v} onClick={() => setStatus(s.id, o.v)}>
                          {o.label}
                        </button>
                      ))}
                    </div>
                    {(cur === 'late' || cur === 'absent' || draft[s.id]?.note) && (
                      <input className="eta-att-note" value={draft[s.id]?.note || ''} onChange={(e) => setNote(s.id, e.target.value)} placeholder="사유 (예: 병결, 학교 행사)" aria-label={`${s.name} 사유`} />
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="eta-sticky-save">
              <span className="eta-muted eta-small">{dirty ? '저장하지 않은 변경이 있어요.' : '모두 저장됨'}</span>
              <button className="btn btn-primary" disabled={!dirty || saving} onClick={() => void save()}>{saving ? '저장 중…' : '출결 저장'}</button>
            </div>
          </div>
        )
      ) : (
        <div className="eta-card">
          <div className="eta-card-head"><h3>최근 5주 출결</h3><span className="eta-muted eta-small">○ 출석 · △ 지각 · ✕ 결석</span></div>
          {!hist ? (
            <p className="eta-muted">불러오는 중…</p>
          ) : hist.dates.length === 0 ? (
            <Empty text="기록이 없어요." />
          ) : (
            <div className="eta-table-scroll">
              <table className="eta-table eta-hist">
                <thead>
                  <tr>
                    <th className="eta-sticky-col">학생</th>
                    {hist.dates.map((d) => <th key={d}>{prettyDate(d).replace(' ', '\n')}</th>)}
                    <th>결석</th>
                  </tr>
                </thead>
                <tbody>
                  {hist.students.map((s) => (
                    <tr key={s.id}>
                      <td className="eta-sticky-col"><strong>{s.name}</strong></td>
                      {hist.dates.map((d) => {
                        const st = hist.map[`${s.id}|${d}`];
                        return <td key={d} className={`hist-${st || 'none'}`}>{st ? SHORT[st] : ''}</td>;
                      })}
                      <td className="eta-num">{hist.dates.filter((d) => hist.map[`${s.id}|${d}`] === 'absent').length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}
