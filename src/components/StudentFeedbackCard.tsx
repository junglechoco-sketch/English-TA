import { useRef, useState } from 'react';
import type { FeedbackItemState, StudentRecord } from '../types/feedback';
import {
  countSentences,
  formatSingleApprovedFeedback,
  verifyDraftFacts,
} from '../utils/feedbackHelpers';
import {
  AlertIcon,
  CheckIcon,
  CopyIcon,
  EditIcon,
  RefreshIcon,
  RotateCcwIcon,
  SealCheckIcon,
  SparklesIcon,
} from './Icons';

interface StudentFeedbackCardProps {
  index: number;
  student: StudentRecord;
  weekLabel: string;
  feedback: FeedbackItemState;
  onUpdateStudent: (
    studentId: string,
    field: keyof Omit<StudentRecord, 'id' | 'tempCode'>,
    value: string
  ) => void;
  onGenerate: (studentId: string) => void;
  onEditDraft: (studentId: string, nextDraft: string) => void;
  onRestoreOriginalDraft: (studentId: string) => void;
  onToggleApprove: (studentId: string) => void;
  onCopySuccess: (message: string) => void;
}

const STATUS_META: Record<
  FeedbackItemState['status'],
  { label: string; className: string }
> = {
  idle: { label: '초안 미생성', className: 'badge-idle' },
  generating: { label: '생성 중...', className: 'badge-generating' },
  draft: { label: '검토 필요', className: 'badge-draft' },
  edited: { label: '수정됨 · 승인 대기', className: 'badge-edited' },
  approved: { label: '승인 완료', className: 'badge-approved' },
  error: { label: '생성 오류', className: 'badge-error' },
};

export function StudentFeedbackCard({
  index,
  student,
  weekLabel,
  feedback,
  onUpdateStudent,
  onGenerate,
  onEditDraft,
  onRestoreOriginalDraft,
  onToggleApprove,
  onCopySuccess,
}: StudentFeedbackCardProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [copiedHere, setCopiedHere] = useState(false);

  const statusMeta = STATUS_META[feedback.status];
  const isGenerating = feedback.status === 'generating';
  const hasDraft = Boolean(feedback.draft.trim());
  const isApproved = feedback.status === 'approved';
  const isModifiedFromAi =
    hasDraft &&
    Boolean(feedback.originalAiDraft) &&
    feedback.draft.trim() !== feedback.originalAiDraft.trim();

  const sentenceCount = countSentences(feedback.draft);
  const isLengthOptimal = sentenceCount >= 3 && sentenceCount <= 5;
  const factChecks = verifyDraftFacts(student, feedback.draft);

  const handleFocusEdit = () => {
    textareaRef.current?.focus();
    const len = textareaRef.current?.value.length ?? 0;
    textareaRef.current?.setSelectionRange(len, len);
  };

  const handleCopySingle = async () => {
    if (!isApproved) return;
    const text = formatSingleApprovedFeedback(student, feedback.draft, weekLabel);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedHere(true);
      onCopySuccess(`${student.name} 승인 피드백을 클립보드에 복사했습니다.`);
      setTimeout(() => setCopiedHere(false), 1800);
    } catch {
      onCopySuccess('클립보드 복사에 실패했습니다. 내보내기 모달에서 복사해 주세요.');
    }
  };

  return (
    <article
      className={`student-card ${isApproved ? 'student-card-approved' : ''}`}
      aria-label={`${student.name} 학습 피드백 카드`}
    >
      <header className="student-card-header">
        <div className="student-identity">
          <span className="student-index">No.{String(index + 1).padStart(2, '0')}</span>
          <div>
            <div className="student-name-row">
              <input
                type="text"
                className="student-name-input"
                value={student.name}
                aria-label="학생 이름"
                onChange={(e) => onUpdateStudent(student.id, 'name', e.target.value)}
              />
              <span className="temp-code-pill" title="AI 호출 시 실명 대신 전송되는 임시 ID">
                {student.tempCode}
              </span>
            </div>
          </div>
        </div>

        <div className="student-header-badges">
          {feedback.inputsDirtySinceGeneration && hasDraft && (
            <span className="dirty-pill" title="초안 생성 이후 입력값이 수정되었습니다">
              입력값 변경됨 · 재생성 권장
            </span>
          )}
          <span className={`status-badge ${statusMeta.className}`}>
            {isApproved && <SealCheckIcon className="mini-seal-icon" />}
            {statusMeta.label}
          </span>
        </div>
      </header>

      <div className="student-card-body">
        {/* Left: Weekly Learning Data Form */}
        <section className="input-pane" aria-label="주간 학습 입력 데이터">
          <div className="pane-title-row">
            <h3 className="pane-title">이번 주 학습 데이터</h3>
            <span className="pane-hint">수정 시 AI 초안에 바로 반영 가능</span>
          </div>

          <div className="form-grid">
            <label className="field-group">
              <span className="field-label">출결</span>
              <input
                type="text"
                className="field-input"
                value={student.attendance}
                placeholder="예: 4회 중 3회 출석, 1회 지각"
                onChange={(e) => onUpdateStudent(student.id, 'attendance', e.target.value)}
              />
            </label>

            <label className="field-group">
              <span className="field-label">과제</span>
              <input
                type="text"
                className="field-input"
                value={student.homework}
                placeholder="예: 3개 중 2개 제출, 단어 과제 미제출"
                onChange={(e) => onUpdateStudent(student.id, 'homework', e.target.value)}
              />
            </label>

            <label className="field-group">
              <span className="field-label">시험</span>
              <input
                type="text"
                className="field-input"
                value={student.exam}
                placeholder="예: 단어 시험 18/20, 문법 시험 72점"
                onChange={(e) => onUpdateStudent(student.id, 'exam', e.target.value)}
              />
            </label>

            <label className="field-group">
              <span className="field-label">강사 메모 (선택)</span>
              <textarea
                rows={2}
                className="field-textarea"
                value={student.teacherMemo}
                placeholder="예: 관계대명사 자주 틀림, 수업 태도 좋음"
                onChange={(e) => onUpdateStudent(student.id, 'teacherMemo', e.target.value)}
              />
            </label>
          </div>
        </section>

        {/* Right: AI Feedback Draft & Approval Controls */}
        <section className="draft-pane" aria-label="AI 피드백 초안 및 승인">
          <div className="pane-title-row">
            <h3 className="pane-title">학부모 전달용 피드백 초안</h3>
            {hasDraft && !isGenerating && (
              <div className="draft-meta-inline">
                <span
                  className={`sentence-pill ${isLengthOptimal ? 'sentence-ok' : 'sentence-warn'}`}
                  title="PRD 기준: 3~5문장"
                >
                  {sentenceCount}문장 {isLengthOptimal ? '(기준 적정)' : '(3~5문장 권장)'}
                </span>
                {feedback.modelUsed && (
                  <span className="model-pill">
                    {feedback.isDemo ? '데모 초안' : feedback.modelUsed}
                  </span>
                )}
              </div>
            )}
          </div>

          {feedback.status === 'idle' && (
            <div className="draft-empty-state">
              <p className="empty-state-title">아직 피드백 초안이 생성되지 않았습니다.</p>
              <p className="empty-state-desc">
                학부모용 존댓말 · 3~5문장 · [잘한 점 → 보완할 점 → 다음 주 목표] 구성으로
                입력 데이터에 근거한 초안을 작성합니다.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onGenerate(student.id)}
              >
                <SparklesIcon className="btn-icon" />
                피드백 생성
              </button>
            </div>
          )}

          {isGenerating && (
            <div className="draft-loading-state" role="status" aria-live="polite">
              <div className="skeleton-line wide" />
              <div className="skeleton-line" />
              <div className="skeleton-line medium" />
              <p className="loading-caption">
                입력값을 바탕으로 학부모용 피드백 초안을 작성하고 있습니다...
              </p>
            </div>
          )}

          {feedback.status === 'error' && (
            <div className="draft-error-state" role="alert">
              <div className="error-text-row">
                <AlertIcon className="error-icon" />
                <p>{feedback.errorMessage || '피드백 생성 중 오류가 발생했습니다.'}</p>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onGenerate(student.id)}
              >
                <RefreshIcon className="btn-icon" />
                다시 시도
              </button>
            </div>
          )}

          {hasDraft && !isGenerating && (
            <>
              <textarea
                ref={textareaRef}
                rows={5}
                className={`draft-textarea ${isApproved ? 'draft-textarea-approved' : ''}`}
                value={feedback.draft}
                aria-label={`${student.name} 피드백 초안 편집`}
                onChange={(e) => onEditDraft(student.id, e.target.value)}
              />

              {factChecks.length > 0 && (
                <div className="fact-check-bar" aria-label="입력값 반영 확인">
                  <span className="fact-check-label">입력 사실 반영:</span>
                  <div className="fact-chips">
                    {factChecks.map((item) => (
                      <span
                        key={item.token}
                        className={`fact-chip ${item.matched ? 'fact-chip-ok' : 'fact-chip-missing'}`}
                        title={
                          item.matched
                            ? `'${item.token}' 값이 초안에 반영되었습니다.`
                            : `'${item.token}' 값이 초안에 직접 포함되지 않았습니다. 직접 확인해 주세요.`
                        }
                      >
                        {item.token} {item.matched ? '✓' : '?'}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="draft-actions">
                <div className="draft-actions-left">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={handleFocusEdit}
                    title="초안 텍스트를 직접 수정합니다"
                  >
                    <EditIcon className="btn-icon" />
                    수정
                  </button>

                  {isModifiedFromAi && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => onRestoreOriginalDraft(student.id)}
                      title="AI가 처음 생성한 초안으로 되돌립니다"
                    >
                      <RotateCcwIcon className="btn-icon" />
                      원본 복원
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onGenerate(student.id)}
                  >
                    <RefreshIcon className="btn-icon" />
                    다시 생성
                  </button>
                </div>

                <div className="draft-actions-right">
                  <button
                    type="button"
                    className={`btn ${isApproved ? 'btn-approved-active' : 'btn-approve'}`}
                    onClick={() => onToggleApprove(student.id)}
                  >
                    <CheckIcon className="btn-icon" />
                    {isApproved ? '승인 완료 (취소)' : '승인'}
                  </button>

                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={!isApproved}
                    title={
                      isApproved
                        ? '승인된 피드백을 복사합니다'
                        : '강사 승인 후 복사할 수 있습니다'
                    }
                    onClick={handleCopySingle}
                  >
                    <CopyIcon className="btn-icon" />
                    {copiedHere ? '복사됨' : '복사'}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </article>
  );
}

