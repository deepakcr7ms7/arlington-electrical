const services = new Set(['Residential electrical', 'Commercial electrical', 'Panel work', 'Outlets & switches', 'TV & entertainment setup', 'Indoor lighting', 'Outdoor lighting']);
const limits = {firstName: 80, lastName: 80, email: 254, phone: 40, service: 80, details: 4000, token: 2048};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/estimate') return new Response(null, {status: 404});

    const origin = request.headers.get('Origin');
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).includes(origin);
    const headers = {'Cache-Control': 'no-store', Vary: 'Origin'};
    if (allowed && origin) headers['Access-Control-Allow-Origin'] = origin;
    const json = (data, status = 200) => Response.json(data, {status, headers});
    if (origin && !allowed) return json({ok: false}, 403);
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: {...headers, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type'}});
    if (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_HOSTNAMES || !env.RESEND_API_KEY || !env.ESTIMATE_EMAIL_TO || !env.ESTIMATE_EMAIL_FROM) return json({ok: false}, 503);
    if (request.method === 'GET') return json({siteKey: env.TURNSTILE_SITE_KEY});
    if (request.method !== 'POST') return json({ok: false}, 405);
    if (!allowed || !request.headers.get('Content-Type')?.startsWith('application/json')) return json({ok: false}, 403);

    try {
      // Bound body size before parsing, including requests without Content-Length.
      const reader = request.body?.getReader();
      if (!reader) return json({ok: false}, 400);
      const decoder = new TextDecoder();
      let raw = '', size = 0;
      while (true) {
        const {value, done} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 32000) { await reader.cancel(); return json({ok: false}, 413); }
        raw += decoder.decode(value, {stream: true});
      }
      let input;
      try { input = JSON.parse(raw + decoder.decode()); } catch { return json({ok: false}, 400); }
      const fields = {};
      for (const [key, max] of Object.entries(limits)) {
        const value = input?.[key] ?? (key === 'details' ? '' : null);
        if (typeof value !== 'string' || value.length > max || (key !== 'details' && !value.trim())) return json({ok: false}, 400);
        fields[key] = value.trim();
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email) || /[\r\n]/.test(fields.email) || !services.has(fields.service) || !/^[+\d().\s-]{7,40}$/.test(fields.phone) || fields.phone.replace(/\D/g, '').length < 7) return json({ok: false}, 400);

      const challenge = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: new URLSearchParams({secret: env.TURNSTILE_SECRET_KEY, response: fields.token}),
        signal: AbortSignal.timeout(5000),
      });
      const check = await challenge.json();
      const hostnames = env.TURNSTILE_HOSTNAMES.split(',').map(value => value.trim());
      if (!challenge.ok || !check.success || check.action !== 'estimate' || !hostnames.includes(check.hostname)) return json({ok: false}, 403);

      const body = [
        `First name: ${fields.firstName}`,
        `Last name: ${fields.lastName}`,
        `Email: ${fields.email}`,
        `Phone: ${fields.phone}`,
        `Service: ${fields.service}`,
        '',
        'Project details:',
        fields.details || '(Not provided)',
      ].join('\n');
      const email = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json'},
        body: JSON.stringify({
          from: env.ESTIMATE_EMAIL_FROM,
          to: [env.ESTIMATE_EMAIL_TO],
          reply_to: fields.email,
          subject: `New estimate request — ${fields.service}`,
          text: body,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!email.ok) { console.error('Estimate email provider rejected the request', email.status); return json({ok: false}, 502); }

      return json({ok: true});
    } catch { console.error('Estimate submission failed'); return json({ok: false}, 502); }
  }
};
