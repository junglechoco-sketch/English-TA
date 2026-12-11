import type { ClassGroup, FeedbackItemState, StudentRecord } from '../types/feedback';

export function sanitizeDisplayName(name: string): string {
  return name.replace(/\(가상\)/g, '').trim() || '학생';
}

export function countSentences(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  const segments = cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return segments.length;
}

export interface FactCheckResult {
  token: string;
  matched: boolean;
}

/**
 * Extracts concrete numeric values and key status words from student inputs
 * so instructors can quickly verify that AI drafts reflect exact facts.
 */
export function verifyDraftFacts(student: StudentRecord, draft: string): FactCheckResult[] {
  if (!draft.trim()) return [];

  const tokens: string[] = [];
  const sourceFields = [student.attendance, student.homework, student.exam];

  for (const field of sourceFields) {
    const numMatches = field.match(/\d+\/\d+|\d+점|\d+회|\d+개/g) || [];
    for (const m of numMatches) {
      if (!tokens.includes(m)) tokens.push(m);
    }
  }

  const keywords = ['지각', '결석', '미제출', '재시험'];
  const combinedSource = `${student.attendance} ${student.homework} ${student.exam}`;
  for (const kw of keywords) {
    if (combinedSource.includes(kw) && !tokens.includes(kw)) {
      tokens.push(kw);
    }
  }

  const normalizedDraft = draft.replace(/\s+/g, ' ');

  return tokens.slice(0, 6).map((token) => {
    let matched = normalizedDraft.includes(token);
    if (!matched && token.endsWith('회')) {
      const bareNum = token.slice(0, -1);
      matched = normalizedDraft.includes(bareNum);
    }
    if (!matched && token.includes('/')) {
      const [part, total] = token.split('/');
      matched =
        normalizedDraft.includes(`${total}문제 중 ${part}`) ||
        normalizedDraft.includes(`${total}개 중 ${part}`) ||
        (normalizedDraft.includes(part) && normalizedDraft.includes(total));
    }
    if (!matched && token === '미제출') {
      matched = /미제출|제출하지|제출이\s*누락|빠진|완료되지/.test(normalizedDraft);
    }
    return { token, matched };
  });
}

export function formatSingleApprovedFeedback(
  student: StudentRecord,
  draft: string,
  weekLabel: string
): string {
  const displayName = sanitizeDisplayName(student.name);
  return `[더 마스터 영어학원 · ${weekLabel} 주간 학습 리포트 - ${displayName} 학생]\n${draft.trim()}`;
}

export function formatApprovedBatchExport(
  classGroup: ClassGroup,
  students: StudentRecord[],
  feedbackMap: Record<string, FeedbackItemState>
): { text: string; approvedCount: number; excludedNames: string[] } {
  const approvedEntries: string[] = [];
  const excludedNames: string[] = [];

  for (const student of students) {
    const item = feedbackMap[student.id];
    if (item && item.status === 'approved' && item.draft.trim()) {
      const displayName = sanitizeDisplayName(student.name);
      approvedEntries.push(`◆ ${displayName} 학생\n${item.draft.trim()}`);
    } else {
      excludedNames.push(student.name);
    }
  }

  const header = `==================================================\nTHE MASTER ENGLISH ACADEMY · 더 마스터 영어학원\n오토조교 주간 학습 피드백 (강사 최종 승인본)\n반: ${classGroup.name} (${classGroup.level})\n기간: ${classGroup.weekLabel}\n승인 인원: ${approvedEntries.length} / ${students.length}명\n==================================================`;

  const body =
    approvedEntries.length > 0
      ? approvedEntries.join('\n\n----------------------------------------\n\n')
      : '(승인된 피드백이 없습니다.)';

  return {
    text: `${header}\n\n${body}\n`,
    approvedCount: approvedEntries.length,
    excludedNames,
  };
}

export function getTodayDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
