export async function onRequestPost(context) {
  const { request, env } = context;
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: 'Server GEMINI_API_KEY is not configured. Please contact the site owner.' },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) {
    return Response.json({ error: 'Missing prompt' }, { status: 400 });
  }

  // Gemini 3.5 Flash-Lite — fast, low-cost default
  const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4 },
      }),
    }
  );

  const data = await res.json();
  if (!res.ok) {
    return Response.json({ error: data?.error?.message || 'Gemini API error' }, { status: res.status });
  }

  const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response from Gemini.';
  return Response.json({ reply });
}
