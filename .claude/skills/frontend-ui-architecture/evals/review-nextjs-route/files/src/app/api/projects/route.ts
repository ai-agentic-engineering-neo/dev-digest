export async function GET(req: Request) {
  // proxy to the internal API
  const res = await fetch(`${process.env.INTERNAL_API_URL}/projects`, { headers: req.headers });
  return new Response(res.body, { status: res.status });
}
