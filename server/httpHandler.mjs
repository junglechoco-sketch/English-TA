import fs from 'node:fs';
import path from 'node:path';
import {
  PROMPT_SPEC,
  generateWeeklyFeedback,
  getServerHealth,
} from './feedbackService.mjs';
import { handleV1 } from './api.mjs';

function sendJson(res, statusCode, body) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    const maxBytes = 256 * 1024;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(Object.assign(new Error('요청 크기가 너무 큽니다.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('잘못된 JSON 요청입니다.'), { statusCode: 400 }));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

export async function handleApiRequest(req, res) {
  const url = (req.url || '').split('?')[0];

  // THE MASTER 1단계 API (로그인 · 학생 · 출결 · 단어 시험 · 숙제 · 대시보드)
  if (url.startsWith('/api/v1/')) {
    return handleV1(req, res);
  }

  if (req.method === 'GET' && url === '/api/health') {
    sendJson(res, 200, {
      ...getServerHealth(),
      promptSpec: PROMPT_SPEC,
    });
    return true;
  }

  if (req.method === 'GET' && url === '/api/classes') {
    try {
      const dataPath = path.resolve(process.cwd(), 'src/data/mockClasses.json');
      const raw = fs.readFileSync(dataPath, 'utf8');
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(raw);
    } catch (error) {
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : '가상 반 데이터를 불러오지 못했습니다.',
      });
    }
    return true;
  }

  if (req.method === 'POST' && url === '/api/generate-feedback') {
    try {
      const body = await readJsonBody(req);
      const result = await generateWeeklyFeedback(body);
      sendJson(res, 200, result);
    } catch (error) {
      const statusCode =
        error && typeof error === 'object' && 'statusCode' in error
          ? Number(error.statusCode) || 500
          : 500;
      const code =
        error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      sendJson(res, statusCode, {
        error: error instanceof Error ? error.message : '피드백 생성 중 오류가 발생했습니다.',
        code,
      });
    }
    return true;
  }

  if (url.startsWith('/api/')) {
    sendJson(res, 404, { error: '지원하지 않는 API 경로입니다.' });
    return true;
  }

  return false;
}

