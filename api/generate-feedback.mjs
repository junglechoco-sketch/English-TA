import { generateWeeklyFeedback } from '../server/feedbackService.mjs';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return Response.json(
        { error: '잘못된 JSON 요청입니다.' },
        { status: 400 }
      );
    }
    const result = await generateWeeklyFeedback(body);
    return Response.json(result, { status: 200 });
  } catch (error) {
    const statusCode =
      error && typeof error === 'object' && 'statusCode' in error
        ? Number(error.statusCode) || 500
        : 500;
    const code =
      error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    return Response.json(
      {
        error: error instanceof Error ? error.message : '피드백 생성 중 오류가 발생했습니다.',
        code,
      },
      { status: statusCode }
    );
  }
}
