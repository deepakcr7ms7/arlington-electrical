const services = new Set(['Residential electrical', 'Commercial electrical', 'Panel work', 'Outlets & switches', 'TV & entertainment setup', 'Indoor lighting', 'Outdoor lighting']);
const limits = {firstName: 80, lastName: 80, email: 254, phone: 40, service: 80, details: 4000, token: 2048};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/estimate') return env.ASSETS.fetch(request);

    const origin = request.headers.get('Origin');
    const allowed = origin === url.origin || (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).includes(origin);
    const headers = {'Cache-Control': 'no-store', Vary: 'Origin'};
    if (allowed && origin) headers['Access-Control-Allow-Origin'] = origin;
    const json = (data, status = 200) => Response.json(data, {status, headers});
    if (origin && !allowed) return json({ok: false}, 403);
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: {...headers, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type'}});
    if (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY || !env.RESEND_API_KEY || !env.ESTIMATE_EMAIL_TO || !env.ESTIMATE_EMAIL_FROM) return json({ok: false}, 503);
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

      const challenge = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {method: 'POST', body: new URLSearchParams({secret: env.TURNSTILE_SECRET_KEY, response: fields.token})});
      const check = await challenge.json();
      const hostnames = (env.TURNSTILE_HOSTNAMES || url.hostname).split(',').map(s => s.trim());
      if (!challenge.ok || !check.success || check.action !== 'estimate' || !hostnames.includes(check.hostname)) return json({ok: false}, 403);

      const body = [ `First name: ${fields.firstName}`, `Last name: ${fields.lastName}`, `Email: ${fields.email}`, `Phone: ${fields.phone}`, `Service: ${fields.service}`, '', 'Project details:', fields.details || '(Not provided)' ].join('\n');
      const email = await fetch('https://api.resend.com/emails', {method: 'POST', headers: {Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json'}, body: JSON.stringify({from: env.ESTIMATE_EMAIL_FROM, to: [env.ESTIMATE_EMAIL_TO], reply_to: fields.email, subject: `New estimate request — ${fields.service}`, text: body})});
      if (!email.ok) { console.error('Estimate email provider rejected the request', email.status); return json({ok: false}, 502); }

      // Send only a brief business alert; don't copy the customer's contact information into SMS.
      // Email acceptance is the primary success criterion, so failed SMS never makes a customer resubmit.
      if (env.SMS_ENABLED === 'true' && env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM && env.ESTIMATE_SMS_TO) {
        try {
          const sms = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {method: 'POST', headers: {Authorization: `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}`}, body: new URLSearchParams({From: env.TWILIO_FROM, To: env.ESTIMATE_SMS_TO, Body: `Arlington Electrical: New ${fields.service} estimate request. Check the estimate inbox for details.`})});
          if (!sms.ok) console.error('Estimate SMS provider rejected the alert', sms.status);
        } catch { console.error('Estimate SMS provider unavailable'); }
      }
      return json({ok: true});
    } catch { console.error('Estimate submission failed'); return json({ok: false}, 502); }
  }
};
