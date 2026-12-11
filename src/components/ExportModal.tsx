import { useState } from 'react';
import type { ClassGroup, FeedbackItemState, StudentRecord } from '../types/feedback';
import {
  downloadTextFile,
  formatApprovedBatchExport,
  getTodayDateStamp,
} from '../utils/feedbackHelpers';
import { CheckIcon, CloseIcon, CopyIcon, DownloadIcon, ShieldCheckIcon } from './Icons';

interface ExportModalProps {
  isOpen: boolean;
  classGroup: ClassGroup;
  students: StudentRecord[];
  feedbackMap: Record<string, FeedbackItemState>;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function ExportModal({
  isOpen,
  classGroup,
  students,
  feedbackMap,
  onClose,
  onNotify,
}: ExportModalProps) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const { text, approvedCount, excludedNames } = formatApprovedBatchExport(
    classGroup,
    students,
    feedbackMap
  );

  const handleCopyAll = async () => {
    if (approvedCount === 0) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onNotify(`승인된 ${approvedCount}명의 피드백을 클립보드에 복사했습니다.`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('클립보드 복사에 실패했습니다. 텍스트 파일 내보내기를 이용해 주세요.');
    }
  };

  const handleDownloadTxt = () => {
    if (approvedCount === 0) return;
    const datePart = getTodayDateStamp();
    const safeClassName = classGroup.name.replace(/\s+/g, '_');
    downloadTextFile(`더마스터영어학원_주간피드백_${safeClassName}_${datePart}.txt`, text);
    onNotify(`승인된 ${approvedCount}명의 피드백을 .txt 파일로 저장했습니다.`);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="export-modal-title">
      <div className="modal-panel">
        <header className="modal-header">
          <div className="modal-title-group">
            <div className="modal-crest-badge" aria-hidden="true">
              <ShieldCheckIcon className="modal-title-icon" />
            </div>
            <div>
              <span className="modal-eyebrow">THE MASTER ENGLISH ACADEMY</span>
              <h2 id="export-modal-title">더 마스터 영어학원 · 승인 리포트 내보내기</h2>
              <p className="modal-subtitle">
                강사 최종 승인이 완료된 학부모 전달용 피드백만 복사·저장 대상에 포함됩니다.
              </p>
            </div>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="닫기">
            <CloseIcon className="btn-icon" />
          </button>
        </header>

        <div className="modal-body">
          <div className="export-summary-bar">
            <span className="export-count-pill">
              <CheckIcon className="mini-icon" />
              승인 완료 {approvedCount}명 / 전체 {students.length}명
            </span>
            {excludedNames.length > 0 && (
              <span className="export-excluded-note">
                미승인 제외: {excludedNames.join(', ')}
              </span>
            )}
          </div>

          <textarea
            readOnly
            rows={14}
            className="export-preview-textarea"
            value={text}
            aria-label="내보내기 미리보기"
          />
        </div>

        <footer className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            닫기
          </button>
          <div className="modal-footer-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={approvedCount === 0}
              onClick={handleCopyAll}
            >
              <CopyIcon className="btn-icon" />
              {copied ? '전체 복사됨' : '승인본 전체 복사'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={approvedCount === 0}
              onClick={handleDownloadTxt}
            >
              <DownloadIcon className="btn-icon" />
              텍스트(.txt) 내보내기
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
