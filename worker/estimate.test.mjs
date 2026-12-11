import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from './estimate.mjs';

const origin = 'https://preview.example.test';
const api = 'https://estimate.example.test/api/estimate';
const env = {
  ALLOWED_ORIGINS: origin,
  TURNSTILE_HOSTNAMES: 'preview.example.test',
  TURNSTILE_SITE_KEY: 'public',
  TURNSTILE_SECRET_KEY: 'secret',
  RESEND_API_KEY: 'test',
  ESTIMATE_EMAIL_TO: 'test@example.test',
  ESTIMATE_EMAIL_FROM: 'sender@example.test',
};
const fields = {firstName: 'Test', lastName: 'Customer', email: 'customer@example.test', phone: '555-555-0123', service: 'Panel work', details: 'Please quote a panel upgrade.', token: 'token'};
const post = (data = fields, from = origin) => new Request(api, {
  method: 'POST',
  headers: {Origin: from, 'Content-Type': 'application/json'},
  body: JSON.stringify(data),
});

test('estimate endpoint allows the hosted form and emails all fields after Turnstile verification', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  let challengeSuccess = true, emailSuccess = true;
  globalThis.fetch = async (url, options) => {
    calls.push({url, options});
    if (url.includes('siteverify')) return Response.json({success: challengeSuccess, action: 'estimate', hostname: 'preview.example.test'});
    if (url.includes('resend')) return Response.json({}, {status: emailSuccess ? 200 : 500});
    throw new Error(`Unexpected provider URL ${url}`);
  };
  try {
    assert.equal((await worker.fetch(new Request('https://estimate.example.test/'), env)).status, 404);
    assert.equal((await worker.fetch(new Request(api), {...env, RESEND_API_KEY: ''})).status, 503);
    const config = await worker.fetch(new Request(api, {headers: {Origin: origin}}), env);
    assert.equal(config.headers.get('Access-Control-Allow-Origin'), origin);
    assert.deepEqual(await config.json(), {siteKey: 'public'});
    const preflight = await worker.fetch(new Request(api, {
      method: 'OPTIONS',
      headers: {Origin: origin, 'Access-Control-Request-Method': 'POST'},
    }), env);
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin);
    assert.match(preflight.headers.get('Access-Control-Allow-Methods'), /POST/);
    assert.equal((await worker.fetch(post(fields, 'https://other.example.test'), env)).status, 403);
    assert.equal((await worker.fetch(post({...fields, email: 'bad'}), env)).status, 400);
    assert.equal(calls.length, 0);
    challengeSuccess = false;
    assert.equal((await worker.fetch(post(), env)).status, 403);
    assert.equal(calls.length, 1);
    challengeSuccess = true; calls.length = 0;
    emailSuccess = false;
    assert.equal((await worker.fetch(post(), env)).status, 502);
    assert.equal(calls.length, 2);
    emailSuccess = true; calls.length = 0;
    assert.deepEqual(await (await worker.fetch(post(), env)).json(), {ok: true});
    assert.equal(calls.length, 2);
    const email = JSON.parse(calls[1].options.body);
    assert.equal(email.from, env.ESTIMATE_EMAIL_FROM);
    assert.deepEqual(email.to, [env.ESTIMATE_EMAIL_TO]);
    assert.equal(email.reply_to, fields.email);
    for (const key of ['firstName','lastName','email','phone','service','details']) assert.ok(email.text.includes(fields[key]));
  } finally { globalThis.fetch = originalFetch; }
});
