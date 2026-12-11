// Vercel 배포용: /api/v1/* 요청을 1단계 API 라우터로 넘깁니다.
// vercel.json 의 rewrites 가 /api/v1/<경로> → /api/v1-router?__path=<경로> 로 보내 줍니다.
import { handleV1 } from '../server/api.mjs';

export default async function handler(req, res) {
  const original = req.url || '/';
  if (!original.startsWith('/api/v1/')) {
    const u = new URL(original, 'http://local');
    const p = u.searchParams.get('__path') || '';
    u.searchParams.delete('__path');
    const qs = u.searchParams.toString();
    req.url = `/api/v1/${p}${qs ? `?${qs}` : ''}`;
  }
  const handled = await handleV1(req, res);
  if (!handled) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: '지원하지 않는 API 경로입니다.' }));
  }
}
