import { PROMPT_SPEC, getServerHealth } from '../server/feedbackService.mjs';

export async function GET() {
  return Response.json({
    ...getServerHealth(),
    promptSpec: PROMPT_SPEC,
  });
}
