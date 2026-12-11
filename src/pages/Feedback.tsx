import { useCallback, useEffect, useState } from 'react';
import App from '../App';
import { api, prettyDate, shiftDate } from '../lib/api';
import type { ClassGroup } from '../types/feedback';
import { PageHead, useApp, useClassChoice } from '../Shell';

// 기존 "오토조교 주간 리포트 스튜디오"를 실제 출결·숙제·단어 시험 기록과 연결한 화면
export function FeedbackPage() {
  const { meta, notify } = useApp();
  const [classId] = useClassChoice();
  const [to, setTo] = useState(meta.today);
  const [groups, setGroups] = useState<ClassGroup[] | null>(null);
  const from = shiftDate(to, -6);

  const load = useCallback(async () => {
    setGroups(null);
    try {
      const all = await Promise.all(meta.classes.map((c) => api<ClassGroup>(`/feedback-data?classId=${c.id}&from=${from}&to=${to}`)));
      setGroups(all);
    } catch (e) {
      notify(e instanceof Error ? e.message : '주간 기록을 불러오지 못했어요.', 'error');
      setGroups([]);
    }
  }, [meta.classes, from, to, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <PageHead
        title="학부모 피드백"
        desc="선택한 주의 출결·숙제·단어 시험 기록이 자동으로 채워져요. 강사 메모를 더하고 초안을 만든 뒤, 확인하고 승인한 것만 복사·내보내기 하세요. 자동 발송은 하지 않아요."
        actions={
          <div className="eta-date-nav">
            <button className="btn btn-ghost btn-sm" onClick={() => setTo(shiftDate(to, -7))} aria-label="이전 주">‹ 이전 주</button>
            <span className="eta-week">{prettyDate(from)} ~ {prettyDate(to)}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setTo(shiftDate(to, 7))} disabled={to >= meta.today} aria-label="다음 주">다음 주 ›</button>
          </div>
        }
      />
      {!groups ? (
        <div className="eta-card eta-muted">주간 기록을 모으는 중…</div>
      ) : groups.length === 0 ? (
        <div className="eta-card eta-muted">볼 수 있는 반이 없어요.</div>
      ) : (
        <App key={`${from}-${to}`} initialClasses={groups} initialClassId={classId} />
      )}
    </>
  );
}
