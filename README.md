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

## Estimate email setup

SiteGround serves the website. A Cloudflare Worker verifies Turnstile and emails the form fields through Resend. The customer's email is the Reply-To address of the notification.

With `ESTIMATE_API_URL` unset, the SiteGround workflow deploys the form in email-app mode. The form prepares an email to Eyan for the visitor to send. Set the variable when the Worker is ready to accept submissions.

1. In Resend, add and verify the sending domain `notify.arlingtonelectricli.com`. Add the DNS records shown by Resend in the domain's DNS provider. Once verified, create a Sending access API key scoped to that subdomain.
2. Create a Managed Cloudflare Turnstile widget for `arlingtonelectricli.com` and `www.arlingtonelectricli.com`. Save the site key and secret key.
3. From the repository root, run `npx wrangler login` and `npx wrangler deploy`. Use `npx wrangler secret put NAME` for each of `RESEND_API_KEY`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, and `ESTIMATE_EMAIL_TO`. Set the recipient to your test inbox for the initial smoke test.
4. In GitHub **Settings → Environments → siteground**, add an environment variable named `ESTIMATE_API_URL`. Use the deployed Worker URL with `/api/estimate` appended. The SiteGround workflow checks the endpoint before uploading the website.
5. Run **Deploy Arlington to SiteGround** from `main`, submit one test estimate from the live site, and verify its fields and Reply-To in your inbox. Set `ESTIMATE_EMAIL_TO` to the approved business inbox immediately after the smoke test. Changing that secret takes effect on the Worker without a SiteGround deploy.

Run `node --test worker/estimate.test.mjs` to verify the endpoint with mocked providers. For local Worker testing, copy `.dev.vars.example` to `.dev.vars` and use `npx wrangler dev`. Keep real credentials in secret storage.
