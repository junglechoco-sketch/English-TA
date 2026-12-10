import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_MODEL = 'gpt-4o-mini';

export const PROMPT_SPEC = {
  tone: '학부모용 정중하고 따뜻한 존댓말 (하십시오체)',
  length: '3~5문장',
  structure: '잘한 점 → 보완할 점 → 다음 주 목표',
  grounding: '입력된 출결·과제·시험·강사 메모만 정확히 반영하고 없는 사실 생성 금지',
  privacy: 'OpenAI 전송 시 학생 실명 대신 임시 ID(tempCode) 사용 후 서버에서 이름 치환',
};

function loadDotEnvIfNeeded() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;

  try {
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex <= 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  } catch {
    // Ignore unreadable .env file and rely on process.env
  }
}

function getApiKey() {
  loadDotEnvIfNeeded();
  const key = (process.env.OPENAI_API_KEY || '').trim();
  if (!key || key === 'your_openai_api_key_here') return '';
  return key;
}

function getModelName() {
  loadDotEnvIfNeeded();
  return (process.env.OPENAI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
}

export function getServerHealth() {
  return {
    ok: true,
    hasApiKey: Boolean(getApiKey()),
    model: getModelName(),
  };
}

function sanitizeDisplayName(name) {
  return String(name || '학생')
    .replace(/\(가상\)/g, '')
    .trim() || '학생';
}

function buildMessages({ student, className, weekLabel }) {
  const tempCode = student.tempCode || 'STD-00';
  const systemPrompt = [
    '당신은 대한민국 영어 학원 강사를 돕는 주간 학습 피드백 초안 작성 AI 조교입니다.',
    '아래 규칙을 반드시 엄격히 지키세요:',
    '1. 말투: 학부모님께 보내는 정중하고 신뢰감 있는 존댓말(예: "~습니다", "~부탁드립니다")을 사용하세요.',
    '2. 길이: 반드시 3문장 이상 5문장 이하로 작성하세요. 불릿 포인트, 번호 매기기, 마크다운 강조(**), 제목은 쓰지 마세요.',
    '3. 구성: 반드시 [잘한 점 → 보완할 점 → 다음 주 목표] 순서가 한 문단 안에 자연스럽게 이어지도록 작성하세요.',
    '4. 사실 엄수(가장 중요): 제공된 출결, 과제, 시험, 강사 메모에 명시된 사실과 수치(점수, 횟수, 미제출 과제명 등)만 정확하게 반영하세요.',
    '5. 환각 금지: 입력에 없는 시험 날짜, 교재명, 단원명, 지난주 대비 변화, 확인되지 않은 태도나 결석 사유 등을 절대 지어내지 마세요. 강사 메모가 비어 있으면 메모 내용은 언급하지 마세요.',
    `6. 개인정보 보호: 학생을 지칭할 때는 반드시 "{{STUDENT}} 학생" 표기만 사용하세요. (입력 임시 ID: ${tempCode})`,
  ].join('\n');

  const memoLine = student.teacherMemo?.trim()
    ? `- 강사 메모: ${student.teacherMemo.trim()}`
    : '- 강사 메모: (없음)';

  const userPrompt = [
    `[반 정보] ${className || '영어 반'} / ${weekLabel || '이번 주'}`,
    `[임시 학생 ID] ${tempCode}`,
    `- 출결: ${student.attendance?.trim() || '입력 없음'}`,
    `- 과제: ${student.homework?.trim() || '입력 없음'}`,
    `- 시험: ${student.exam?.trim() || '입력 없음'}`,
    memoLine,
    '',
    '위 정보만을 근거로 학부모님께 전달할 주간 학습 피드백 초안을 3~5문장으로 작성해 주세요.',
  ].join('\n');

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];
}

function replaceStudentTokens(text, student) {
  const displayName = sanitizeDisplayName(student.name);
  let output = text.trim();
  output = output.replace(/\{\{STUDENT\}\}\s*학생/g, `${displayName} 학생`);
  output = output.replace(/\{\{STUDENT\}\}/g, displayName);
  if (student.tempCode) {
    const escaped = student.tempCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    output = output.replace(new RegExp(escaped, 'g'), `${displayName} 학생`);
  }
  return output;
}

function buildDemoDraft({ student }) {
  const displayName = sanitizeDisplayName(student.name);
  const attendance = student.attendance?.trim() || '출결 확인 완료';
  const homework = student.homework?.trim() || '과제 확인 완료';
  const exam = student.exam?.trim() || '시험 확인 완료';
  const memo = student.teacherMemo?.trim();

  const hasPositiveMemo = memo && /(좋음|우수|빠름|성실|적극|안정|높음|꼼꼼)/.test(memo);
  const hasMissedHw = /(미제출|안\s*냄|누락)/.test(homework);
  const hasLateOrAbsent = /(지각|결석)/.test(attendance);

  const sentence1 = `안녕하세요, ${displayName} 학생 학부모님. 이번 주 ${displayName} 학생은 출결(${attendance})과 시험(${exam})에 참여하며 학습을 이어갔습니다.${hasPositiveMemo ? ' 특히 수업 중 강사 관찰 사항에서도 긍정적인 모습이 확인되었습니다.' : ''}`;
  const sentence2 = memo
    ? `과제 현황은 ${homework}이며, 강사 메모 기준(${memo}) 부분을 중심으로 학습 내용을 점검했습니다.`
    : `과제 현황은 ${homework}으로 확인되어 제출 현황과 학습 정확도를 함께 살펴보았습니다.`;
  const sentence3Parts = [];
  if (hasLateOrAbsent) sentence3Parts.push('출결 시간 관리');
  if (hasMissedHw) sentence3Parts.push('미제출 과제 보완');
  if (!hasLateOrAbsent && !hasMissedHw) sentence3Parts.push('이번 주 학습 내용 복습');

  const sentence3 = `다음 주에는 ${sentence3Parts.join(' 및 ')}에 집중하여 시험과 과제 완성도를 한 단계 더 높이는 것을 목표로 지도하겠습니다.`;
  const sentence4 = '가정에서도 주간 학습 내용을 가볍게 확인해 주시면 큰 도움이 되겠습니다. 감사합니다.';

  return [sentence1, sentence2, sentence3, sentence4].join(' ');
}

export async function generateWeeklyFeedback(payload) {
  const { student, className, weekLabel, demoMode } = payload || {};
  if (!student || typeof student !== 'object') {
    const err = new Error('학생 데이터가 올바르지 않습니다.');
    err.statusCode = 400;
    throw err;
  }

  const apiKey = getApiKey();
  const model = getModelName();

  if (demoMode) {
    return {
      draft: buildDemoDraft({ student }),
      model: 'demo-template (오프라인 체험)',
      generatedAt: new Date().toISOString(),
      isDemo: true,
    };
  }

  if (!apiKey) {
    const err = new Error(
      '서버에 OPENAI_API_KEY 환경 변수가 설정되지 않았습니다. 프로젝트 루트의 .env 파일에 OPENAI_API_KEY를 입력하거나 상단 데모 모드로 체험해 주세요.'
    );
    err.statusCode = 400;
    err.code = 'MISSING_API_KEY';
    throw err;
  }

  const messages = buildMessages({ student, className, weekLabel });

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.25,
      max_tokens: 450,
    }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const apiMessage =
      data?.error?.message || `OpenAI API 요청 실패 (HTTP ${response.status})`;
    const err = new Error(apiMessage);
    err.statusCode = response.status >= 400 && response.status < 600 ? response.status : 502;
    err.code = data?.error?.code || 'OPENAI_API_ERROR';
    throw err;
  }

  const rawContent = data?.choices?.[0]?.message?.content;
  if (!rawContent || typeof rawContent !== 'string') {
    const err = new Error('OpenAI 응답에서 피드백 초안을 읽을 수 없습니다.');
    err.statusCode = 502;
    throw err;
  }

  return {
    draft: replaceStudentTokens(rawContent, student),
    model: data?.model || model,
    generatedAt: new Date().toISOString(),
    isDemo: false,
  };
}
