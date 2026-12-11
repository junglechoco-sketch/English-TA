import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, canManage, prettyDate } from '../lib/api';
import { ClassPicker, Field, Modal, PageHead, useApp, useClassChoice } from '../Shell';
import { Empty } from './Dashboard';

interface Stats { entered: number; average: number | null; retestCount: number; passCount: number }
interface Test { id: string; classId: string; date: string; title: string; range: string; total: number; stats: Stats }
interface Detail { test: Test; className: string; students: { id: string; name: string }[]; scores: Record<string, { correct: number | null; retestPassed: boolean }>; threshold: number; stats: Stats }

export function WordTestsPage() {
  const { meta, notify } = useApp();
  const [classId, setClassId] = useClassChoice();
  const [tests, setTests] = useState<Test[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<null | { id?: string; date: string; title: string; range: string; total: string }>(null);
  const manage = canManage(meta.user);

  const load = useCallback(async () => {
    if (!classId) return;
    try {
      setTests(await api<Test[]>(`/word-tests?classId=${classId}`));
    } catch (e) {
      notify(e instanceof Error ? e.message : '시험 목록을 불러오지 못했어요.', 'error');
    }
  }, [classId, notify]);

  useEffect(() => {
    setTests(null);
    setOpenId(null);
    void load();
  }, [load]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    try {
      const body = { classId, date: form.date, title: form.title, range: form.range, total: Number(form.total) };
      const t = await api<Test>(form.id ? `/word-tests/${form.id}` : '/word-tests', { method: form.id ? 'PUT' : 'POST', body });
      notify(form.id ? '시험 정보를 고쳤어요.' : '시험을 등록했어요. 점수를 입력하세요.');
      setForm(null);
      await load();
      setOpenId(t.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장하지 못했어요.', 'error');
    }
  };

  const nextDay = useMemo(() => {
    const nums = (tests || []).map((t) => Number(/Day\s*(\d+)/i.exec(t.title)?.[1] || 0));
    const n = nums.length ? Math.max(...nums) + 1 : 1;
    return `Day ${n} 단어 시험`;
  }, [tests]);

  return (
    <>
      <PageHead
        title="단어 시험"
        desc={`점수를 넣으면 정답률이 자동 계산되고, ${meta.settings.retestThreshold}% 미만은 재시험 대상으로 표시돼요.`}
        actions={manage && <button className="btn btn-primary" onClick={() => setForm({ date: meta.today, title: nextDay, range: '', total: '20' })}>+ 시험 등록</button>}
      />
      <div className="eta-card eta-toolbar"><ClassPicker value={classId} onChange={setClassId} /></div>

      {openId ? (
        <TestDetail
          id={openId}
          onBack={() => {
            setOpenId(null);
            void load();
          }}
          onEdit={(t) => setForm({ id: t.id, date: t.date, title: t.title, range: t.range, total: String(t.total) })}
          onDeleted={() => {
            setOpenId(null);
            void load();
          }}
        />
      ) : (
        <div className="eta-card">
          {!tests ? (
            <p className="eta-muted">불러오는 중…</p>
          ) : tests.length === 0 ? (
            <Empty text={manage ? '아직 시험이 없어요. 오른쪽 위 "시험 등록"으로 시작하세요.' : '아직 등록된 시험이 없어요.'} />
          ) : (
            <div className="eta-table-scroll">
              <table className="eta-table">
                <thead>
                  <tr><th>날짜</th><th>시험</th><th>범위</th><th className="r">문항</th><th className="r">입력</th><th className="r">평균</th><th className="r">재시험</th></tr>
                </thead>
                <tbody>
                  {tests.map((t) => (
                    <tr key={t.id} className="eta-click" onClick={() => setOpenId(t.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpenId(t.id)}>
                      <td className="nowrap">{prettyDate(t.date)}</td>
                      <td><strong>{t.title}</strong></td>
                      <td className="eta-muted">{t.range}</td>
                      <td className="r">{t.total}</td>
                      <td className="r">{t.stats.entered}</td>
                      <td className="r">{t.stats.average == null ? '–' : `${t.stats.average}%`}</td>
                      <td className="r">{t.stats.retestCount ? <span className="eta-chip chip-bad">{t.stats.retestCount}명</span> : <span className="eta-chip chip-ok">0</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {form && (
        <Modal title={form.id ? '시험 정보 수정' : '단어 시험 등록'} onClose={() => setForm(null)}>
          <form className="eta-form" onSubmit={submit}>
            <Field label="반"><input value={meta.classes.find((c) => c.id === classId)?.name || ''} disabled /></Field>
            <div className="eta-form-row">
              <Field label="시험 날짜"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required /></Field>
              <Field label="문항 수"><input type="number" min={1} max={500} value={form.total} onChange={(e) => setForm({ ...form, total: e.target.value })} required /></Field>
            </div>
            <Field label="시험 이름"><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
            <Field label="범위" hint="예: 중학영단어 9000 중급 0031–0060"><input value={form.range} onChange={(e) => setForm({ ...form, range: e.target.value })} /></Field>
            <div className="eta-form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>취소</button>
              <button className="btn btn-primary">{form.id ? '저장' : '등록하고 점수 입력'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

function TestDetail({ id, onBack, onEdit, onDeleted }: { id: string; onBack: () => void; onEdit: (t: Test) => void; onDeleted: () => void }) {
  const { meta, notify } = useApp();
  const [d, setD] = useState<Detail | null>(null);
  const [vals, setVals] = useState<Record<string, { correct: string; retestPassed: boolean }>>({});
  const [saving, setSaving] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  const load = useCallback(async () => {
    const r = await api<Detail>(`/word-tests/${id}`);
    setD(r);
    const v: Record<string, { correct: string; retestPassed: boolean }> = {};
    for (const s of r.students) v[s.id] = { correct: r.scores[s.id]?.correct == null ? '' : String(r.scores[s.id].correct), retestPassed: !!r.scores[s.id]?.retestPassed };
    setVals(v);
  }, [id]);

  useEffect(() => {
    load().catch((e) => notify(e instanceof Error ? e.message : '시험을 불러오지 못했어요.', 'error'));
  }, [load, notify]);

  const dirty = useMemo(() => {
    if (!d) return false;
    return d.students.some((s) => {
      const o = d.scores[s.id];
      const v = vals[s.id];
      return (o?.correct == null ? '' : String(o.correct)) !== (v?.correct ?? '') || !!o?.retestPassed !== !!v?.retestPassed;
    });
  }, [d, vals]);

  if (!d) return <div className="eta-card eta-muted">불러오는 중…</div>;
  const total = d.test.total;
  const live = d.students.map((s) => {
    const v = vals[s.id] || { correct: '', retestPassed: false };
    const n = v.correct === '' ? null : Number(v.correct);
    const valid = n == null || (Number.isInteger(n) && n >= 0 && n <= total);
    const rate = n == null || !valid ? null : Math.round((n / total) * 1000) / 10;
    return { s, v, n, valid, rate, below: rate != null && rate < d.threshold };
  });
  const entered = live.filter((x) => x.rate != null);
  const avg = entered.length ? Math.round((entered.reduce((a, x) => a + (x.rate || 0), 0) / entered.length) * 10) / 10 : null;
  const invalid = live.some((x) => !x.valid);

  const save = async () => {
    setSaving(true);
    try {
      await api(`/word-tests/${id}/scores`, { method: 'PUT', body: { scores: live.map((x) => ({ studentId: x.s.id, correct: x.n, retestPassed: x.v.retestPassed })) } });
      notify('점수를 저장했어요.');
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '저장하지 못했어요.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const del = async () => {
    try {
      await api(`/word-tests/${id}`, { method: 'DELETE' });
      notify('시험을 숨겼어요. (기록은 보관돼요)');
      onDeleted();
    } catch (e) {
      notify(e instanceof Error ? e.message : '실패했어요.', 'error');
    }
  };

  return (
    <div className="eta-card">
      <div className="eta-card-head eta-wrap">
        <div>
          <button className="eta-link" onClick={onBack}>← 시험 목록</button>
          <h3 className="eta-detail-title">{d.test.title} <span className="eta-muted eta-small">{d.className} · {prettyDate(d.test.date)} · {total}문항</span></h3>
          {d.test.range && <p className="eta-muted eta-small">범위: {d.test.range}</p>}
        </div>
        {canManage(meta.user) && (
          <div className="eta-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => onEdit(d.test)}>정보 수정</button>
            {confirmDel ? (
              <>
                <span className="eta-small">숨길까요?</span>
                <button className="btn btn-outline btn-sm" onClick={() => void del()}>숨기기</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(false)}>취소</button>
              </>
            ) : (
              <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(true)}>숨기기</button>
            )}
          </div>
        )}
      </div>

      <div className="eta-mini-stats">
        <span>입력 <strong>{entered.length}/{d.students.length}</strong></span>
        <span>평균 <strong>{avg == null ? '–' : `${avg}%`}</strong></span>
        <span>통과 <strong>{entered.filter((x) => !x.below).length}</strong></span>
        <span className="eta-bad-text">재시험 <strong>{entered.filter((x) => x.below && !x.v.retestPassed).length}</strong></span>
        <span className="eta-muted">기준 {d.threshold}% = {Math.ceil((d.threshold / 100) * total)}개 이상</span>
      </div>

      <ul className="eta-score-list">
        {live.map(({ s, v, valid, rate, below }) => (
          <li key={s.id} className={`eta-score-row ${below ? (v.retestPassed ? 'is-passed' : 'is-below') : ''}`}>
            <strong className="eta-score-name">{s.name}</strong>
            <span className="eta-score-input">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={total}
                value={v.correct}
                aria-invalid={!valid}
                aria-label={`${s.name} 맞은 개수`}
                onChange={(e) => setVals((p) => ({ ...p, [s.id]: { ...v, correct: e.target.value } }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('.eta-score-input input'));
                    const i = inputs.indexOf(e.currentTarget);
                    inputs[i + 1]?.focus();
                  }
                }}
              />
              <span className="eta-muted">/ {total}</span>
            </span>
            <span className="eta-num eta-score-rate">{!valid ? <span className="eta-bad-text">0~{total}</span> : rate == null ? '' : `${rate}%`}</span>
            <span className="eta-score-flag">
              {below && (
                <label className="eta-check">
                  <input type="checkbox" checked={v.retestPassed} onChange={(e) => setVals((p) => ({ ...p, [s.id]: { ...v, retestPassed: e.target.checked } }))} />
                  {v.retestPassed ? '재시험 통과' : '재시험 대상'}
                </label>
              )}
              {rate != null && !below && <span className="eta-chip chip-ok">통과</span>}
            </span>
          </li>
        ))}
      </ul>
      <div className="eta-sticky-save">
        <span className="eta-muted eta-small">{invalid ? `맞은 개수는 0~${total} 사이로 넣어 주세요.` : dirty ? '저장하지 않은 변경이 있어요. (Enter로 다음 칸 이동)' : '모두 저장됨'}</span>
        <button className="btn btn-primary" disabled={!dirty || invalid || saving} onClick={() => void save()}>{saving ? '저장 중…' : '점수 저장'}</button>
      </div>
    </div>
  );
}
