export type DraftStatus = 'idle' | 'generating' | 'draft' | 'edited' | 'approved' | 'error';

export interface StudentRecord {
  id: string;
  tempCode: string;
  name: string;
  attendance: string;
  homework: string;
  exam: string;
  teacherMemo: string;
}

export interface ClassGroup {
  id: string;
  name: string;
  level: string;
  schedule: string;
  weekLabel: string;
  students: StudentRecord[];
}

export interface FeedbackItemState {
  status: DraftStatus;
  draft: string;
  originalAiDraft: string;
  errorMessage?: string;
  generatedAt?: string;
  approvedAt?: string;
  modelUsed?: string;
  isDemo?: boolean;
  inputsDirtySinceGeneration: boolean;
}

export interface ServerHealth {
  ok: boolean;
  hasApiKey: boolean;
  model: string;
}

export interface GenerateFeedbackRequest {
  student: StudentRecord;
  className: string;
  weekLabel: string;
  demoMode?: boolean;
}

export interface GenerateFeedbackResponse {
  draft: string;
  model: string;
  generatedAt: string;
  isDemo: boolean;
}

