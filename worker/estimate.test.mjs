import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from './estimate.mjs';

const origin = 'https://preview.example.test';
const env = {TURNSTILE_SITE_KEY: 'public', TURNSTILE_SECRET_KEY: 'secret', RESEND_API_KEY: 'test', ESTIMATE_EMAIL_TO: 'test@example.test', ESTIMATE_EMAIL_FROM: 'sender@example.test', SMS_ENABLED: 'true', TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 'test', TWILIO_FROM: '+15555550100', ESTIMATE_SMS_TO: '+16312630792'};
const fields = {firstName: 'Test', lastName: 'Customer', email: 'customer@example.test', phone: '555-555-0123', service: 'Panel work', details: 'Please quote a panel upgrade.', token: 'token'};
const post = (data = fields, from = origin) => new Request(`${origin}/api/estimate`, {method: 'POST', headers: {Origin: from, 'Content-Type': 'application/json'}, body: JSON.stringify(data)});

test('estimate endpoint validates input, sends complete email, and optionally alerts by SMS', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  let challengeSuccess = true, emailSuccess = true, smsSuccess = true;
  globalThis.fetch = async (url, options) => {
    calls.push({url, options});
    if (url.includes('siteverify')) return Response.json({success: challengeSuccess, action: 'estimate', hostname: 'preview.example.test'});
    if (url.includes('resend')) return Response.json({}, {status: emailSuccess ? 200 : 500});
    return Response.json({}, {status: smsSuccess ? 201 : 500});
  };
  try {
    const config = await worker.fetch(new Request(`${origin}/api/estimate`), env);
    assert.deepEqual(await config.json(), {siteKey: 'public'});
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
    assert.equal(calls.length, 3);
    const email = JSON.parse(calls[1].options.body);
    assert.deepEqual(email.to, [env.ESTIMATE_EMAIL_TO]);
    assert.equal(email.reply_to, fields.email);
    for (const key of ['firstName','lastName','email','phone','service','details']) assert.ok(email.text.includes(fields[key]));
    assert.equal(calls[2].options.body.get('To'), env.ESTIMATE_SMS_TO);
    assert.ok(!calls[2].options.body.get('Body').includes(fields.email));
    smsSuccess = false; calls.length = 0;
    assert.deepEqual(await (await worker.fetch(post(), env)).json(), {ok: true});
    calls.length = 0;
    assert.deepEqual(await (await worker.fetch(post(), {...env, SMS_ENABLED: 'false'})).json(), {ok: true});
    assert.equal(calls.length, 2);
  } finally { globalThis.fetch = originalFetch; }
});
