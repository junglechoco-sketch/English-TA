import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api, prettyDate, shiftDate } from '../lib/api';
import { PageHead, useApp } from '../Shell';

interface Dash {
  date: string;
  threshold: number;
  todayClasses: { id: string; name: string; level: string; startTime: string; endTime: string; students: number; checked: number }[];
  totals: { students: number; classes: number };
  attendance: { expected: number; present: number; late: number; absent: number; unchecked: number; list: { studentId: string; name: string; className: string; status: string; note: string }[] };
  testsToday: { id: string; title: string; className: string; total: number; stats: { entered: number; average: number | null; retestCount: number; passCount: number } }[];
  retest: { testId: string; studentId: string; name: string; className: string; title: string; date: string; score: string; rate: number }[];
  missingHomework: { homeworkId: string; studentId: string; name: string; className: string; title: string; dueDate: string; status: string }[];
  attention: { studentId: string; name: string; className: string; reasons: string[] }[];
}

const ATT_LABEL: Record<string, string> = { late: '지각', absent: '결석', present: '출석' };
const HW_LABEL: Record<string, string> = { missing: '미제출', partial: '일부', unchecked: '미확인' };

export function DashboardPage() {
  const { meta, go, notify } = useApp();
  const [date, setDate] = useState(meta.today);
  const [d, setD] = useState<Dash | null>(null);

  const load = useCallback(async () => {
    try {
      setD(await api<Dash>(`/dashboard?date=${date}`));
    } catch (e) {
      notify(e instanceof Error ? e.message : '대시보드를 불러오지 못했어요.', 'error');
    }
  }, [date, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const isToday = date === meta.today;
  const day = isToday ? '오늘' : prettyDate(date);

  return (
    <>
      <PageHead
        title={`${prettyDate(date)} ${isToday ? '오늘의 현황' : '현황'}`}
        desc={`${meta.user.role === 'owner' ? '전체 반' : '담당 반'} 기준 · 재시험 기준 ${meta.settings.retestThreshold}% 미만`}
        actions={
          <div className="eta-date-nav">
            <button className="btn btn-ghost btn-sm" onClick={() => setDate(shiftDate(date, -1))} aria-label="전날">‹</button>
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="날짜" />
            <button className="btn btn-ghost btn-sm" onClick={() => setDate(shiftDate(date, 1))} aria-label="다음날">›</button>
            {!isToday && <button className="btn btn-ghost btn-sm" onClick={() => setDate(meta.today)}>오늘</button>}
          </div>
        }
      />
      {!d ? (
        <div className="eta-card eta-muted">불러오는 중…</div>
      ) : (
        <>
          <section className="eta-kpis">
            <Kpi label="재원생" value={`${d.totals.students}명`} sub={`${d.totals.classes}개 반`} />
            <Kpi label={`${day} 출석`} value={`${d.attendance.present + d.attendance.late}/${d.attendance.expected}`} sub={d.attendance.unchecked ? `미체크 ${d.attendance.unchecked}명` : '체크 완료'} tone={d.attendance.unchecked ? 'warn' : 'ok'} />
            <Kpi label="결석·지각" value={`${d.attendance.absent} · ${d.attendance.late}`} sub="결석 · 지각" tone={d.attendance.absent ? 'bad' : undefined} />
            <Kpi label="재시험 대상" value={`${d.retest.length}명`} sub="최근 2주" tone={d.retest.length ? 'bad' : 'ok'} />
            <Kpi label="숙제 미제출" value={`${d.missingHomework.filter((x) => x.status !== 'unchecked').length}건`} sub={`미확인 ${d.missingHomework.filter((x) => x.status === 'unchecked').length}건`} tone={d.missingHomework.length ? 'warn' : 'ok'} />
          </section>

          <div className="eta-grid-2">
            <Panel title={`${day} 수업`} action={<button className="eta-link" onClick={() => go('attendance')}>출결 체크 →</button>}>
              {d.todayClasses.length === 0 ? (
                <Empty text={`${day}은 예정된 수업이 없어요.`} />
              ) : (
                <ul className="eta-list">
                  {d.todayClasses.map((c) => (
                    <li key={c.id} className="eta-list-row">
                      <span className="eta-time">{c.startTime || '--:--'}</span>
                      <span className="eta-grow">
                        <strong>{c.name}</strong>
                        <span className="eta-muted eta-small"> {c.level}</span>
                      </span>
                      <span className={`eta-chip ${c.checked >= c.students ? 'chip-ok' : 'chip-warn'}`}>출결 {c.checked}/{c.students}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title={`${day} 결석·지각`}>
              {d.attendance.list.length === 0 ? (
                <Empty text="결석·지각 학생이 없어요." />
              ) : (
                <ul className="eta-list">
                  {d.attendance.list.map((a) => (
                    <li key={a.studentId} className="eta-list-row">
                      <span className="eta-grow"><strong>{a.name}</strong> <span className="eta-muted eta-small">{a.className}</span></span>
                      {a.note && <span className="eta-muted eta-small">{a.note}</span>}
                      <span className={`eta-chip ${a.status === 'absent' ? 'chip-bad' : 'chip-warn'}`}>{ATT_LABEL[a.status]}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title={`${day} 단어 시험`} action={<button className="eta-link" onClick={() => go('word-tests')}>시험 관리 →</button>}>
              {d.testsToday.length === 0 ? (
                <Empty text={`${day} 등록된 단어 시험이 없어요.`} />
              ) : (
                <ul className="eta-list">
                  {d.testsToday.map((t) => (
                    <li key={t.id} className="eta-list-row">
                      <span className="eta-grow"><strong>{t.title}</strong> <span className="eta-muted eta-small">{t.className}</span></span>
                      <span className="eta-num">{t.stats.average == null ? '입력 전' : `평균 ${t.stats.average}%`}</span>
                      <span className={`eta-chip ${t.stats.retestCount ? 'chip-bad' : 'chip-ok'}`}>재시험 {t.stats.retestCount}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="재시험 대상" action={<span className="eta-muted eta-small">최근 2주 · 통과 처리 전</span>}>
              {d.retest.length === 0 ? (
                <Empty text="재시험 대상이 없어요." />
              ) : (
                <ul className="eta-list eta-scroll-list">
                  {d.retest.map((r) => (
                    <li key={r.testId + r.studentId} className="eta-list-row">
                      <span className="eta-grow"><strong>{r.name}</strong> <span className="eta-muted eta-small">{r.className} · {r.title}</span></span>
                      <span className="eta-num">{r.score}</span>
                      <span className="eta-chip chip-bad">{r.rate}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="숙제 미제출" action={<button className="eta-link" onClick={() => go('homework')}>숙제 관리 →</button>}>
              {d.missingHomework.length === 0 ? (
                <Empty text="미제출 숙제가 없어요." />
              ) : (
                <ul className="eta-list eta-scroll-list">
                  {d.missingHomework.map((h) => (
                    <li key={h.homeworkId + h.studentId} className="eta-list-row">
                      <span className="eta-grow"><strong>{h.name}</strong> <span className="eta-muted eta-small">{h.className} · {h.title}</span></span>
                      <span className="eta-muted eta-small">~{prettyDate(h.dueDate)}</span>
                      <span className={`eta-chip ${h.status === 'missing' ? 'chip-bad' : 'chip-warn'}`}>{HW_LABEL[h.status]}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="학부모 안내 필요" action={<button className="eta-link" onClick={() => go('feedback')}>피드백 작성 →</button>}>
              {d.attention.length === 0 ? (
                <Empty text="최근 2주 기준으로 안내가 필요한 학생이 없어요." />
              ) : (
                <ul className="eta-list">
                  {d.attention.map((a) => (
                    <li key={a.studentId} className="eta-list-row">
                      <span className="eta-grow"><strong>{a.name}</strong> <span className="eta-muted eta-small">{a.className}</span></span>
                      <span className="eta-chip chip-warn">{a.reasons.join(' · ')}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="eta-muted eta-small eta-note">최근 2주 결석·재시험·숙제 미제출이 각각 2회 이상인 학생이에요.</p>
            </Panel>
          </div>
        </>
      )}
    </>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'ok' | 'warn' | 'bad' }) {
  return (
    <div className={`eta-kpi ${tone ? `kpi-${tone}` : ''}`}>
      <span className="eta-kpi-label">{label}</span>
      <strong className="eta-kpi-value">{value}</strong>
      {sub && <span className="eta-kpi-sub">{sub}</span>}
    </div>
  );
}

export function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="eta-card">
      <div className="eta-card-head">
        <h3>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ text }: { text: string }) {
  return <p className="eta-empty-line">{text}</p>;
}
