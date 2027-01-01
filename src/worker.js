// Runs on Cloudflare. The files in /public are served automatically, so this
// only has to handle POST /api/networks.
import { INSTRUCTIONS, cleanText, readLines } from '../public/ai-shared.js';

const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/networks') return new Response('Not found', { status: 404 });
    if (request.method !== 'POST') return reply({ error: 'Use POST.' }, 405);
    // Only accept calls from this site's own page, and not too many of them.
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return reply({ error: 'Not allowed.' }, 403);
    if (env.LIMITER && !(await env.LIMITER.limit({ key: request.headers.get('cf-connecting-ip') || 'unknown' })).success) return reply({ error: 'Too many. Wait a minute.' }, 429);
    let text = null;
    try { text = cleanText(JSON.parse((await request.text()).slice(0, 5000))); } catch { /* handled below */ }
    if (!text) return reply({ error: 'Nothing to read.' }, 400);
    try {
      let networks = [], answer = '';
      for (let attempt = 0; attempt < 2 && !networks.length; attempt++) {
        const result = await env.AI.run(MODEL, {
          messages: [{ role: 'system', content: INSTRUCTIONS }, { role: 'user', content: text }],
          max_tokens: 400,
          temperature: 0.1 + attempt * 0.4,
        });
        const said = result?.response ?? result?.choices?.[0]?.message?.content ?? result;
        answer = typeof said === 'string' ? said : JSON.stringify(said);
        networks = readLines(answer, text);
      }
      // If nothing could be read, send the start of the answer so the page can show it.
      return reply(networks.length ? { networks } : { networks, answer: String(answer).slice(0, 200) });
    } catch (error) {
      console.error('Planning failed:', error?.message);
      return reply({ error: 'The AI isn’t available.' }, 502);
    }
  },
};
