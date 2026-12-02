# Arlington Electrical

A static site for Arlington Electrical, built with HTML, CSS, and vanilla JavaScript.

## Local preview

From the repository root, run:

```sh
python -m http.server 8000 --directory dist
```

Open [localhost:8000](http://localhost:8000). On Windows, use `py` in place of `python` if needed.

## Project layout

| Path | Contents |
| --- | --- |
| `dist/index.html` | Page content and markup |
| `dist/assets/lighting-scene.css` | All styles: design tokens, hero, sections, dialogs |
| `dist/assets/card-reveal.js` | Hero lights-on switch and video, Selected Work showcase and the Services cutaway selector (tabs, swipe), dialogs, call button |
| `dist/assets/images/hero/` | Hero poster |
| `dist/assets/images/selected-work/` | Project gallery photos |
| `dist/assets/images/process/` | Process section photos |
| `dist/assets/images/shared/` | Site logo and photos used across sections |
| `dist/assets/videos/hero/` | Hero video |
| `dist/assets/images/unused/` and `dist/assets/videos/unused/` | Existing media without references on the current page |

When adding media, place it under the matching image or video section and update the reference in `dist/index.html`. Keep media used in more than one section in a `shared/` folder.

## Deployment

Serve `dist/` as the web root. The site needs no build command or package installation. The hosting configuration is in `.openai/hosting.json`.

## Estimate notifications (feature branch)

The estimate form now uses a Cloudflare Worker instead of opening the customer's email app. Email is sent through Resend, with all form fields and the customer's address as Reply-To. Optional SMS alerts go to the configured business number after the email has been accepted. SMS is off by default for testing.

1. Create a Resend API key and verify a sending domain (or follow Resend's test-sender restrictions).
2. Create a Cloudflare Turnstile widget for the preview hostname and eventual production website hostname.
3. Copy `.dev.vars.example` to `.dev.vars` (not tracked), set `ESTIMATE_EMAIL_TO` to your test inbox, set `ESTIMATE_EMAIL_FROM` to the verified sender, and fill in the Resend and Turnstile keys.
4. Run `npx wrangler dev` to serve the site and Worker together. Use the local test widget settings prescribed by Turnstile for local development; do not deploy test keys.
5. To enable SMS, configure a Twilio account and an authorized SMS-capable sender, put their credentials in `.dev.vars`, and set `SMS_ENABLED=true` only when ready to receive test texts. The business destination is `+16312630792`; trial and US sender registration restrictions may apply.
6. For a deployed Worker, set credentials and the recipient in Cloudflare's encrypted secrets (for example `npx wrangler secret put RESEND_API_KEY`), and configure the production widget hostname. Set `SMS_ENABLED=true` in the deployment configuration only after the SMS sender and recipient are ready.

For GitHub Pages, deploy the Worker separately and change `data-endpoint` on `#estimate-form` to its HTTPS `/api/estimate` URL. Set `ALLOWED_ORIGINS` to the actual website origin(s), and `TURNSTILE_HOSTNAMES` to the allowed website hostname(s). Keep private keys and recipient configuration server-side. GitHub Pages alone cannot deliver email or SMS.

Run the mocked endpoint test with `node --test worker/estimate.test.mjs`. It does not send real emails or texts.
