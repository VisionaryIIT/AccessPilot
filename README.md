# AccessPilot

See [INTEGRATIONS.md](INTEGRATIONS.md) for MongoDB authentication, Atlas and Gemini-powered Qdrant retrieval.

See [AWS deployment](aws/EC2.md) and the [verification report](VERIFICATION.md). The recommended AWS path uses Amplify Hosting and a single EC2 Docker host.
Make Every Website Accessible.

AccessPilot loads a public HTML page in Chromium, runs axe-core, ranks barriers, explains them and shows repair examples. Deploy changes on the source site, then rescan to compare failed rule IDs. A score of 100 does not establish compliance.

## Run locally

Use Node 22.13+ and npm from the repository root.

```sh
npm ci
npx playwright install chromium --only-shell
npm start
```

In a second terminal run `npm run dev` and open http://localhost:5173. Keep both processes running. The Vite proxy sends /api to port 4000. On a fresh machine the first backend startup may take several minutes. Without MONGODB_URI, development downloads MongoDB 8.0.12 using mongodb-memory-server-core and runs a real mongod in .data. Set MONGODB_URI to use a local service or Atlas instead.

Copy .env.example to .env at the repository root for server configuration. Never commit secrets.

| Name | Purpose |
| --- | --- |
| MONGODB_URI | Required in production. Atlas → Connect → Drivers. Include an accesspilot database name and scoped database user. |
| JWT_SECRET | Random secret of at least 32 characters. Development uses an ephemeral key by default. |
| ORIGIN | Exact browser origin without trailing slash. Default http://localhost:5173. |
| PORT | Express port, defaults to 4000. |
| GEMINI_API_KEY | Optional server key from [Google AI Studio](https://aistudio.google.com/apikey). Omit for local rules only. |
| GEMINI_MODEL | Defaults to gemini-3.5-flash-lite. Set to a model available to your key. |
| VITE_API_URL | Amplify build variable or client/.env.local. Use the public HTTPS API URL ending in /api. Defaults to /api. |

## Demo and checks

1. Enter https://example.com and start a free audit. Observe the actual stages and open a finding. The website and its results can change.
2. Compare the original element with the example or Gemini suggestion. Copy and adapt it in your own codebase. No code runs in AccessPilot.
3. Choose Download PDF, then Rescan & verify. An unchanged site may show zero change. To demonstrate resolution, publish a change on a site you control before rescanning.
4. Open Dashboard for scores, severity counts, frequent rules and history. For a crawl try https://www.w3.org/ with two pages.
5. Use Sign in to create an account before starting audits you want associated with it. Guest history stays with that browser profile.

`npm test` runs scoring, comparison, URL policy, aggregation and fallback checks. `npm run build` creates client/dist. With both servers running, `npm run demo` drives Chromium through the workflow, checks the PDF signature, narrow layouts, account registration and login. It creates two audits and a disposable account. Set DEMO_URL to a deployed UI URL to repeat there. The demo expects example.com to have at least one supported finding.

## Architecture

- client/src uses Vite, React Router, Axios, Tailwind, Manrope, Lucide, Framer Motion and Recharts. Results and charts load on demand. Code is syntax highlighted with highlight.js and never mounted as page content.
- server/app.js and auth.js serve Express REST endpoints with origin checks, request limits, bcrypt and signed JWTs. Guest authorization uses a random UUID capability whose digest is stored in MongoDB. Account JWTs expire in eight hours and are held in HttpOnly cookies. Logout expires the cookie. sessionStorage contains only a UI flag. Protect both like passwords.
- server/services/jobs.js runs one production audit or two development audits at a time. server/scanners handles URL validation, public DNS resolution, pinned HTTP connections, redirect checks, Chromium, axe and same-origin page aggregation. WebSockets and service workers are disabled. The browser uses a nonworking proxy for unhandled requests.
- server/models stores User, Scan, AccessibilityIssue and RepairSuggestion via Mongoose. The UI aggregates the latest 100 workspace scans. Score averages use completed scans. Resolved counts sum comparison events.
- server/ai/advice.js accepts a replaceable provider. Gemini receives the first sample of up to 15 real rules, including snippets. An absent key, invalid response or provider timeout falls back to axe guidance and local templates. Unsupported rules may have guidance only. server/services/report.js uses PDFKit.

## API

Send JSON and the guest crypto.randomUUID() as a Bearer value. Authenticated requests use the session cookie with credentials included. Production POST requests require the configured Origin. Auth endpoints and GET /health need no token.

| Method and path | Result |
| --- | --- |
| POST /api/auth/register, POST /api/auth/login | Send email and password (10+ characters, max 72 bytes). Sets an HttpOnly session cookie. |
| GET /api/auth/me, POST /api/auth/logout | Check session or clear cookie. |
| POST /api/scans | Send {"url":"https://example.com","pageLimit":1}. Returns 202 with _id. Limit 1–3. |
| GET /api/scans/:id | Poll about every two seconds for running, complete or failed. Completed payload includes issues, repairs and summary. |
| GET /api/scans | Latest workspace records, newest first. |
| POST /api/scans/:id/verify | New 202 job using the saved page list. |
| GET /api/scans/:id/report | PDF attachment for a completed scan. |

Invalid input returns 400, unavailable records 404, incomplete reports 409 and busy or rate-limited requests 429.

## Method and limits

Each failed rule contributes weight × (1 + log2(affected count)). Weights are 10 critical, 6 serious, 3 moderate and 1 minor. Score = round(10000 / (100 + summed penalties)). Counts are element-rule instances, so one element may appear more than once. Up to 30 samples per rule are retained. Comparison uses rule IDs, not element identity. Percentage is relative score change. A rule disappearing can also reflect changed content or missing resources.

Only use public pages you are authorized to audit. No custom ports, query strings, fragments or embedded credentials. Crawls follow selected top-level informational links on the same origin, one hop only. If a selected page fails the job fails to avoid a misleading comparison. A page has a 25-second navigation timeout and a 50-second browser budget after launch. Request caps, bot protections, client-side rendering and restricted network methods can change what axe sees. Manually verify usability, keyboard focus, alternative text quality and assistive technology.

Page snippets may contain personal data even with attribute filtering. Avoid sensitive inputs. Stored audits persist until removed from MongoDB. Do not enable Gemini without permission to share samples. AI suggestions can be wrong.

## Alternative deployment (legacy Render and Vercel files)

Production requires SCAN_HOSTS and an HTTPS ORIGIN. Configure CROSS_SITE_COOKIE=true on unrelated domains. Use the AWS guide for the current deployment.

1. Push the project to a Git repository accessible to Render and Vercel. Create a MongoDB Atlas cluster, database user and network access rules for the backend.
2. Import the repository root in Vercel using vercel.json. Reserve its production origin. On Render create a Blueprint from render.yaml using the Dockerfile. Enter MONGODB_URI and ORIGIN and optionally add GEMINI_API_KEY. Allocate enough memory for Chromium. Check /health.
3. Set VITE_API_URL in Vercel to the Render HTTPS URL ending in /api and redeploy. Use the exact matching production origin. Run the demo against that URL and review the PDF.
4. Use one API instance. Restarts mark running scans failed. Before unrestricted public use, isolate the browser in a hardened worker with network-level egress restrictions, enable and validate Chromium sandboxing on the host, enforce retention and resource quotas and move jobs to a durable queue for horizontal scaling. The Docker configuration alone does not provide those guarantees.
