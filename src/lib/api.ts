// 서버 API 호출 도우미와 공통 타입
export type Role = 'owner' | 'teacher' | 'assistant';

export interface User {
  id: string;
  username: string;
  name: string;
  role: Role;
  roleLabel: string;
  active: boolean;
}

export interface ClassInfo {
  id: string;
  name: string;
  level: string;
  days: number[];
  startTime: string;
  endTime: string;
  teacherId: string | null;
  assistantIds: string[];
  studentCount?: number;
}

export interface Student {
  id: string;
  name: string;
  school: string;
  grade: string;
  classId: string;
  phone?: string;
  parentName?: string;
  parentPhone?: string;
  memo: string;
  status: 'active' | 'hidden';
  updatedAt?: string;
}

export interface Settings {
  retestThreshold: number;
  academyName: string;
}

export interface Meta {
  user: User;
  classes: ClassInfo[];
  staff: User[];
  settings: Settings;
  today: string;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T = unknown>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    method: options.method || 'GET',
    headers: options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: 'same-origin',
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error || `요청에 실패했습니다 (${res.status})`;
    if (res.status === 401) window.dispatchEvent(new Event('eta:unauthorized'));
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

export function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function prettyDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${m}/${d} (${DAY_NAMES[dt.getDay()]})`;
}

export function scheduleText(c: Pick<ClassInfo, 'days' | 'startTime' | 'endTime'>): string {
  const days = (c.days || []).map((d) => DAY_NAMES[d]).join('·');
  const time = c.startTime ? `${c.startTime}~${c.endTime || ''}` : '';
  return [days, time].filter(Boolean).join(' ') || '시간 미정';
}

export function canManage(user: User): boolean {
  return user.role === 'owner' || user.role === 'teacher';
}
