import mockClasses from '../src/data/mockClasses.json' with { type: 'json' };

export async function GET() {
  return Response.json(mockClasses);
}
