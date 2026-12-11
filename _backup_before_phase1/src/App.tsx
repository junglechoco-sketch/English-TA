import { useCallback, useEffect, useMemo, useState } from 'react';
import './App.css';
import { ExportModal } from './components/ExportModal';
import {
  AlertIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  MasterCrestIcon,
  PlusIcon,
  RotateCcwIcon,
  SealCheckIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from './components/Icons';
import { StudentFeedbackCard } from './components/StudentFeedbackCard';
import rawMockClasses from './data/mockClasses.json';
import type {
  ClassGroup,
  FeedbackItemState,
  GenerateFeedbackResponse,
  ServerHealth,
  StudentRecord,
} from './types/feedback';

type FilterTab = 'all' | 'pending' | 'approved';

const INITIAL_CLASSES = rawMockClasses as ClassGroup[];

function createInitialFeedbackState(): FeedbackItemState {
  return {
    status: 'idle',
    draft: '',
    originalAiDraft: '',
    inputsDirtySinceGeneration: false,
  };
}

function buildInitialFeedbackMap(classes: ClassGroup[]): Record<string, FeedbackItemState> {
  const map: Record<string, FeedbackItemState> = {};
  for (const cls of classes) {
    for (const student of cls.students) {
      map[student.id] = createInitialFeedbackState();
    }
  }
  return map;
}

function cloneInitialClasses(): ClassGroup[] {
  return INITIAL_CLASSES.map((cls) => ({
    ...cls,
    students: cls.students.map((s) => ({ ...s })),
  }));
}

export function App() {
  const [classes, setClasses] = useState<ClassGroup[]>(() => cloneInitialClasses());
  const [selectedClassId, setSelectedClassId] = useState<string>(INITIAL_CLASSES[0].id);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, FeedbackItemState>>(() =>
    buildInitialFeedbackMap(INITIAL_CLASSES)
  );
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [showSpecPanel, setShowSpecPanel] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    running: boolean;
    completed: number;
    total: number;
  }>({ running: false, completed: 0, total: 0 });

  const notify = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerHealth | null) => {
        if (active && data) {
          setHealth(data);
        }
      })
      .catch(() => {
        if (active) {
          setHealth({ ok: false, hasApiKey: false, model: 'gpt-4o-mini' });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const currentClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? classes[0],
    [classes, selectedClassId]
  );

  const stats = useMemo(() => {
    const students = currentClass.students;
    let generated = 0;
    let approved = 0;
    let generating = 0;
    for (const s of students) {
      const fb = feedbackMap[s.id];
      if (!fb) continue;
      if (fb.status === 'generating') generating += 1;
      if (fb.draft.trim()) generated += 1;
      if (fb.status === 'approved') approved += 1;
    }
    return {
      total: students.length,
      generated,
      approved,
      generating,
      pending: students.length - approved,
    };
  }, [currentClass.students, feedbackMap]);

  const filteredStudents = useMemo(() => {
    return currentClass.students.filter((student) => {
      const fb = feedbackMap[student.id];
      if (filterTab === 'approved') return fb?.status === 'approved';
      if (filterTab === 'pending') return fb?.status !== 'approved';
      return true;
    });
  }, [currentClass.students, feedbackMap, filterTab]);

  const handleUpdateStudent = useCallback(
    (
      studentId: string,
      field: keyof Omit<StudentRecord, 'id' | 'tempCode'>,
      value: string
    ) => {
      setClasses((prev) =>
        prev.map((cls) =>
          cls.id !== selectedClassId
            ? cls
            : {
                ...cls,
                students: cls.students.map((s) =>
                  s.id === studentId ? { ...s, [field]: value } : s
                ),
              }
        )
      );

      setFeedbackMap((prev) => {
        const current = prev[studentId];
        if (!current || !current.draft.trim()) return prev;
        return {
          ...prev,
          [studentId]: {
            ...current,
            inputsDirtySinceGeneration: true,
          },
        };
      });
    },
    [selectedClassId]
  );

  const generateForStudent = useCallback(
    async (student: StudentRecord, cls: ClassGroup, useDemo: boolean) => {
      setFeedbackMap((prev) => ({
        ...prev,
        [student.id]: {
          ...(prev[student.id] ?? createInitialFeedbackState()),
          status: 'generating',
          errorMessage: undefined,
        },
      }));

      try {
        const response = await fetch('/api/generate-feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            student,
            className: cls.name,
            weekLabel: cls.weekLabel,
            demoMode: useDemo,
          }),
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.error || '피드백 생성 요청에 실패했습니다.');
        }

        const result = data as GenerateFeedbackResponse;
        setFeedbackMap((prev) => ({
          ...prev,
          [student.id]: {
            status: 'draft',
            draft: result.draft,
            originalAiDraft: result.draft,
            generatedAt: result.generatedAt,
            modelUsed: result.model,
            isDemo: result.isDemo,
            inputsDirtySinceGeneration: false,
          },
        }));
      } catch (err) {
        const message =
          err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.';
        setFeedbackMap((prev) => ({
          ...prev,
          [student.id]: {
            ...(prev[student.id] ?? createInitialFeedbackState()),
            status: 'error',
            errorMessage: message,
          },
        }));
      }
    },
    []
  );

  const handleGenerateSingle = useCallback(
    (studentId: string) => {
      const student = currentClass.students.find((s) => s.id === studentId);
      if (!student) return;
      void generateForStudent(student, currentClass, demoMode);
    },
    [currentClass, demoMode, generateForStudent]
  );

  const handleGenerateAll = useCallback(async () => {
    const targets = currentClass.students;
    if (targets.length === 0 || batchProgress.running) return;

    setBatchProgress({ running: true, completed: 0, total: targets.length });
    const queue = [...targets];
    const concurrency = 3;

    const worker = async () => {
      while (queue.length > 0) {
        const nextStudent = queue.shift();
        if (!nextStudent) break;
        await generateForStudent(nextStudent, currentClass, demoMode);
        setBatchProgress((prev) => ({
          running: true,
          completed: prev.completed + 1,
          total: targets.length,
        }));
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, targets.length) }, () => worker())
    );

    setBatchProgress({ running: false, completed: targets.length, total: targets.length });
    notify(`${currentClass.name} 학생 ${targets.length}명의 피드백 초안 생성을 완료했습니다.`);
  }, [batchProgress.running, currentClass, demoMode, generateForStudent, notify]);

  const handleEditDraft = useCallback((studentId: string, nextDraft: string) => {
    setFeedbackMap((prev) => {
      const current = prev[studentId];
      if (!current) return prev;
      return {
        ...prev,
        [studentId]: {
          ...current,
          draft: nextDraft,
          status: 'edited',
          approvedAt: undefined,
        },
      };
    });
  }, []);

  const handleRestoreOriginalDraft = useCallback((studentId: string) => {
    setFeedbackMap((prev) => {
      const current = prev[studentId];
      if (!current || !current.originalAiDraft) return prev;
      return {
        ...prev,
        [studentId]: {
          ...current,
          draft: current.originalAiDraft,
          status: 'draft',
          approvedAt: undefined,
        },
      };
    });
  }, []);

  const handleToggleApprove = useCallback(
    (studentId: string) => {
      setFeedbackMap((prev) => {
        const current = prev[studentId];
        if (!current || !current.draft.trim()) return prev;
        const willApprove = current.status !== 'approved';
        const nextStatus = willApprove
          ? 'approved'
          : current.draft.trim() !== current.originalAiDraft.trim()
            ? 'edited'
            : 'draft';

        return {
          ...prev,
          [studentId]: {
            ...current,
            status: nextStatus,
            approvedAt: willApprove ? new Date().toISOString() : undefined,
          },
        };
      });
    },
    []
  );

  const handleResetClassSample = useCallback(() => {
    const originalClass = INITIAL_CLASSES.find((c) => c.id === selectedClassId);
    if (!originalClass) return;

    setClasses((prev) =>
      prev.map((cls) =>
        cls.id === selectedClassId
          ? {
              ...originalClass,
              students: originalClass.students.map((s) => ({ ...s })),
            }
          : cls
      )
    );

    setFeedbackMap((prev) => {
      const next = { ...prev };
      for (const s of currentClass.students) {
        delete next[s.id];
      }
      for (const s of originalClass.students) {
        next[s.id] = createInitialFeedbackState();
      }
      return next;
    });

    notify(`${originalClass.name} 샘플 데이터를 초기 상태로 되돌렸습니다.`);
  }, [currentClass.students, notify, selectedClassId]);

  const handleAddCustomStudent = useCallback(() => {
    const nextIndex = currentClass.students.length + 1;
    const prefix = selectedClassId === 'class-high-b' ? 'B' : 'A';
    const newId = `stu-custom-${Date.now()}`;
    const newStudent: StudentRecord = {
      id: newId,
      tempCode: `STD-${prefix}${String(nextIndex).padStart(2, '0')}`,
      name: `신규학생${nextIndex} (가상)`,
      attendance: '4회 중 4회 출석',
      homework: '3개 중 3개 제출',
      exam: '단어 시험 18/20, 문법 시험 85점',
      teacherMemo: '',
    };

    setClasses((prev) =>
      prev.map((cls) =>
        cls.id === selectedClassId
          ? { ...cls, students: [...cls.students, newStudent] }
          : cls
      )
    );
    setFeedbackMap((prev) => ({
      ...prev,
      [newId]: createInitialFeedbackState(),
    }));
    setFilterTab('all');
    notify('새 가상 학생 입력 폼을 추가했습니다.');
  }, [currentClass.students.length, notify, selectedClassId]);

  const approvalRate = stats.total > 0 ? Math.round((stats.approved / stats.total) * 100) : 0;

  return (
    <div className="app-shell">
      {/* Top Prestige Obsidian & Gold Navigation */}
      <header className="top-header">
        <div className="top-header-inner">
          <div className="brand-block">
            <div className="brand-logo" aria-hidden="true">
              <MasterCrestIcon className="brand-logo-icon" />
            </div>
            <div>
              <span className="brand-eyebrow">THE MASTER ENGLISH ACADEMY</span>
              <div className="brand-title-row">
                <h1 className="brand-title">더 마스터 영어학원</h1>
                <span className="mvp-badge">오토조교 · 주간 리포트 스튜디오</span>
              </div>
              <p className="brand-subtitle">
                AI가 사실 기반으로 초안을 작성하고, 강사의 최종 승인으로 완성하는 품격 있는 학부모 피드백 시스템
              </p>
            </div>
          </div>

          <div className="header-controls">
            <button
              type="button"
              className="btn btn-header-ghost btn-sm"
              onClick={() => setShowSpecPanel((v) => !v)}
            >
              <ShieldCheckIcon className="btn-icon" />
              프롬프트 · 보안 기준
            </button>

            <div
              className={`api-status-pill ${
                demoMode
                  ? 'api-status-demo'
                  : health?.hasApiKey
                    ? 'api-status-ok'
                    : 'api-status-warn'
              }`}
              title="OpenAI API 키는 서버 환경 변수(.env)에만 저장되며 브라우저로 전달되지 않습니다."
            >
              <span className="status-dot" />
              {demoMode
                ? '데모 모드 활성'
                : health?.hasApiKey
                  ? `OpenAI 서버 연결됨 (${health.model})`
                  : 'OpenAI API 키 미설정'}
            </div>
          </div>
        </div>
        <div className="header-gold-hairline" />
      </header>

      <main className="main-content">
        {/* Luxury Academy Showcase Banner */}
        <section className="academy-hero-card" aria-label="더 마스터 영어학원 주간 리포트 현황">
          <div className="academy-hero-left">
            <div className="academy-seal-emblem" aria-hidden="true">
              <MasterCrestIcon className="academy-seal-icon" />
            </div>
            <div>
              <span className="academy-hero-kicker">EXECUTIVE ACADEMIC REPORT · {currentClass.weekLabel}</span>
              <h2 className="academy-hero-heading">
                {currentClass.name} 주간 학습 피드백 데스크
              </h2>
              <p className="academy-hero-desc">
                {currentClass.level} · {currentClass.schedule} · 출결, 과제, 시험 데이터 기반 맞춤 피드백
              </p>
            </div>
          </div>

          <div className="academy-kpi-grid">
            <div className="kpi-tile">
              <span className="kpi-label">관리 학생</span>
              <strong className="kpi-value">{stats.total}명</strong>
            </div>
            <div className="kpi-tile">
              <span className="kpi-label">초안 작성</span>
              <strong className="kpi-value">{stats.generated}명</strong>
            </div>
            <div className="kpi-tile kpi-tile-gold">
              <span className="kpi-label">최종 승인</span>
              <strong className="kpi-value">
                <SealCheckIcon className="kpi-seal-icon" />
                {stats.approved}명
              </strong>
            </div>
            <div className="kpi-progress-tile">
              <div className="kpi-progress-head">
                <span className="kpi-label">승인 진행률</span>
                <strong className="kpi-rate">{approvalRate}%</strong>
              </div>
              <div className="kpi-progress-track" aria-hidden="true">
                <div
                  className="kpi-progress-fill"
                  style={{ width: `${approvalRate}%` }}
                />
              </div>
            </div>
          </div>
        </section>
        {/* API Key Setup Notice when missing */}
        {health && !health.hasApiKey && !demoMode && (
          <section className="notice-banner" role="region" aria-label="서버 API 키 안내">
            <div className="notice-banner-text">
              <AlertIcon className="notice-icon" />
              <div>
                <strong>서버 환경 변수에 <code>OPENAI_API_KEY</code>가 아직 설정되지 않았습니다.</strong>
                <p>
                  프로젝트 루트의 <code>.env</code> 파일에 <code>OPENAI_API_KEY=sk-...</code>를
                  저장한 뒤 서버를 재시작하면 실제 OpenAI API로 초안이 생성됩니다. (API 키는 브라우저에
                  노출되지 않습니다.)
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setDemoMode(true);
                notify('데모 모드가 켜졌습니다. 실제 API 없이 흐름을 체험할 수 있습니다.');
              }}
            >
              API 키 없이 데모 모드로 체험
            </button>
          </section>
        )}

        {demoMode && (
          <section className="notice-banner notice-banner-demo" role="region" aria-label="데모 모드 안내">
            <div className="notice-banner-text">
              <SparklesIcon className="notice-icon" />
              <div>
                <strong>데모 모드 체험 중</strong>
                <p>
                  현재 OpenAI API 호출 대신 입력값 기반 샘플 템플릿으로 초안을 생성합니다.
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setDemoMode(false)}
            >
              실제 OpenAI API 모드로 전환
            </button>
          </section>
        )}

        {/* Collapsible Prompt & Security Spec Panel */}
        {showSpecPanel && (
          <section className="spec-panel" aria-label="프롬프트 및 보안 규칙">
            <div className="spec-panel-header">
              <h2>적용된 프롬프트 · 보안 기준 (PRD 준수)</h2>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setShowSpecPanel(false)}
                aria-label="닫기"
              >
                <CloseIcon className="btn-icon" />
              </button>
            </div>
            <div className="spec-grid">
              <div className="spec-card">
                <span className="spec-label">말투 · 길이</span>
                <p>학부모용 정중한 존댓말 (하십시오체) / 3~5문장</p>
              </div>
              <div className="spec-card">
                <span className="spec-label">문단 구성</span>
                <p>잘한 점 → 보완할 점 → 다음 주 목표</p>
              </div>
              <div className="spec-card">
                <span className="spec-label">사실 엄수 규칙</span>
                <p>입력된 출결·과제·시험·메모만 반영하고 없는 사실 생성 금지</p>
              </div>
              <div className="spec-card">
                <span className="spec-label">키 보안 · 개인정보</span>
                <p>API 키는 서버 환경 변수 전용 · AI 호출 시 임시 ID 전송 후 서버 치환</p>
              </div>
            </div>
          </section>
        )}

        {/* Step 1: Class Selection & Primary Workflow Bar */}
        <section className="toolbar-card" aria-label="반 선택 및 일괄 작업">
          <div className="toolbar-top">
            <div className="class-selector-group">
              <label htmlFor="class-select" className="toolbar-label">
                담당 반 선택
              </label>
              <div className="class-tabs" role="tablist" aria-label="반 목록">
                {classes.map((cls) => (
                  <button
                    key={cls.id}
                    type="button"
                    role="tab"
                    aria-selected={cls.id === currentClass.id}
                    className={`class-tab ${cls.id === currentClass.id ? 'class-tab-active' : ''}`}
                    onClick={() => setSelectedClassId(cls.id)}
                  >
                    <span>{cls.name}</span>
                    <span className="class-tab-count">{cls.students.length}명</span>
                  </button>
                ))}
              </div>
              <p className="class-meta-text">
                {currentClass.level} · {currentClass.schedule} · <strong>{currentClass.weekLabel}</strong>
              </p>
            </div>

            <div className="toolbar-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleAddCustomStudent}
                title="가상 학생 입력 폼 1명을 추가합니다"
              >
                <PlusIcon className="btn-icon" />
                학생 추가
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleResetClassSample}
                title="현재 반의 학생 데이터와 초안을 초기 샘플로 되돌립니다"
              >
                <RotateCcwIcon className="btn-icon" />
                샘플 초기화
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={batchProgress.running || currentClass.students.length === 0}
                onClick={handleGenerateAll}
              >
                <SparklesIcon className="btn-icon" />
                {batchProgress.running
                  ? `생성 중 (${batchProgress.completed}/${batchProgress.total})`
                  : `전체 피드백 생성 (${currentClass.students.length}명)`}
              </button>
            </div>
          </div>

          {/* Progress & Filter Bar */}
          <div className="toolbar-bottom">
            <div className="filter-tabs" role="tablist" aria-label="검토 상태 필터">
              <button
                type="button"
                role="tab"
                aria-selected={filterTab === 'all'}
                className={`filter-pill ${filterTab === 'all' ? 'filter-pill-active' : ''}`}
                onClick={() => setFilterTab('all')}
              >
                전체 {stats.total}명
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filterTab === 'pending'}
                className={`filter-pill ${filterTab === 'pending' ? 'filter-pill-active' : ''}`}
                onClick={() => setFilterTab('pending')}
              >
                승인 대기 {stats.pending}명
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filterTab === 'approved'}
                className={`filter-pill ${filterTab === 'approved' ? 'filter-pill-active' : ''}`}
                onClick={() => setFilterTab('approved')}
              >
                승인 완료 {stats.approved}명
              </button>
            </div>

            <div className="export-cta-group">
              <span className="progress-summary">
                초안 {stats.generated}/{stats.total} ·{' '}
                <strong className={stats.approved > 0 ? 'text-approved' : ''}>
                  승인 {stats.approved}/{stats.total}
                </strong>
              </span>
              <button
                type="button"
                className={`btn ${stats.approved > 0 ? 'btn-approve' : 'btn-outline'}`}
                disabled={stats.approved === 0}
                title={
                  stats.approved === 0
                    ? '최소 1명 이상의 피드백을 승인해야 내보낼 수 있습니다.'
                    : '강사가 승인한 피드백만 모아 복사하거나 .txt로 내보냅니다.'
                }
                onClick={() => setIsExportOpen(true)}
              >
                <DownloadIcon className="btn-icon" />
                승인본 내보내기 ({stats.approved}명)
              </button>
            </div>
          </div>
        </section>

        {/* Student List */}
        <section className="student-list" aria-label="학생별 학습 데이터 및 피드백 목록">
          {filteredStudents.length === 0 ? (
            <div className="empty-filter-box">
              <CheckIcon className="empty-filter-icon" />
              <p>해당 상태의 학생이 없습니다.</p>
            </div>
          ) : (
            filteredStudents.map((student) => {
              const originalIndex = currentClass.students.findIndex((s) => s.id === student.id);
              return (
                <StudentFeedbackCard
                  key={student.id}
                  index={originalIndex}
                  student={student}
                  weekLabel={currentClass.weekLabel}
                  feedback={feedbackMap[student.id] ?? createInitialFeedbackState()}
                  onUpdateStudent={handleUpdateStudent}
                  onGenerate={handleGenerateSingle}
                  onEditDraft={handleEditDraft}
                  onRestoreOriginalDraft={handleRestoreOriginalDraft}
                  onToggleApprove={handleToggleApprove}
                  onCopySuccess={notify}
                />
              );
            })
          )}
        </section>
      </main>

      <ExportModal
        isOpen={isExportOpen}
        classGroup={currentClass}
        students={currentClass.students}
        feedbackMap={feedbackMap}
        onClose={() => setIsExportOpen(false)}
        onNotify={notify}
      />

      {toastMessage && (
        <div className="toast-banner" role="status" aria-live="polite">
          <CheckIcon className="toast-icon" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}

export default App;
