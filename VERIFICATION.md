# AccessPilot release verification

**Local and live-provider checks passed. Public AWS testing is pending.** See [EC2 and Amplify instructions](aws/EC2.md).

| Check | Observed result |
|---|---|
| Unit tests | 7 passed. Includes public-address rules, scoring, comparisons, crawl aggregation, vector validation and fallback. |
| Ingestion | 13 entries upserted to Qdrant Cloud. 1,536 dimensions returned by Gemini. Semantic and filtered contrast queries passed. |
| Live integrations | Atlas ping, Qdrant collection configuration, vector retrieval, real example.com axe finding and Gemini generation passed. |
| Chromium UI | Both scans scored 85 with nine instances and three rules. The browser verified original code, AI suggestion and clipboard against Atlas records, opened history, and downloaded a four-page PDF. Three rules remained, none were introduced or resolved. |
| Local authentication | Registration, protected account, cookie settings, guest isolation, logout, login and API restart persistence passed with temporary MongoDB. |
| Docker | Built linux/amd64 with Playwright Chromium. A 1 CPU, 1,250 MiB limit passed real scanning and PDF, health and restart tests. Peak cgroup memory was 687 MiB including startup, registration and a small scan. That interval used 1.41 CPU-seconds. |
| Docker with external providers | One example.com audit returned three Gemini fixes for three rules. A W3C homepage + News crawl completed with no failed rules. The combined container peaked at 282 MiB. The calls used approximately 1.44 and 3.16 CPU-seconds respectively. PDF endpoints returned PDF signatures. These small samples do not predict heavy-page performance. |
| Application accessibility | Local axe runs on landing, login and guest dashboard returned zero violations with one inconclusive check each. Manual testing is still required. |
| Hosting build | Root npm run build and bundle URL/marker checks passed with a reserved documentation IP for the build test only. |
| Public URL, IP certificate, auto-renewal, Amplify Git integration and cross-site authentication | BLOCKED until AWS provisioning and live acceptance. |

## Reproduction

- npm test, npm run qa, npm run build. For the Docker path build with docker build --platform linux/amd64 -t accesspilot:qa . then npm run qa:docker. The container test uses cgroup v2 counters and local Docker.
- Run node qdrant-qa.mjs for the separate temporary Qdrant numeric storage contract test and real W3C crawl. This is independent of the live semantic test.
- With authorized keys, npm run kb:ingest modifies the specified collection. npm run integrations:check calls real providers. With the local UI/API connected to Atlas, node live-qa.mjs creates two guest audits and compares the UI with MongoDB. Provider costs can apply.
- Run node aws/ui-check.mjs against the running UI and follow the deployment guide for the deployed test. Static production mode and restricted hosts can yield different findings than local development.

Limitations include one production scan slot, in-process jobs, a single VM, trusted-host-only production audits and browser cookie restrictions between unrelated sites. The default database fallback is development-only. A passing automated score does not establish WCAG compliance.
