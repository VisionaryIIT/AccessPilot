# AccessPilot configuration

The root .env file is ignored by Git. Never share its contents or put server keys in Vite settings. Use Node 22 and npm ci. Install Chromium with npx playwright install chromium --only-shell. Copy .env.example only when .env does not exist.

## Server setup

- MONGODB_URI comes from Atlas → Connect → Drivers. Set the database path to /accesspilot before any query string. Use a database user with readWrite only for the application database and allow only the server's IP in Network Access. URL-encode username and password separately. Without a URI, development uses the existing local .data database. Production requires the URI. Switching databases does not transfer history. Back up and migrate all collections together to preserve ObjectIds if moving local data to Atlas.
- JWT_SECRET should be a stable, randomly generated secret of at least 32 characters, required in production. Registration and login use the MongoDB User model and bcrypt. Eight-hour HttpOnly sessions protect /account. Guest workspaces remain separate. Existing users without a password hash require an identity-verified recovery before login. Do not recreate those users or change scan owners. No records are deleted by this update.
- GEMINI_API_KEY comes from Google AI Studio → API keys. Use a key enabled for the Gemini Developer API. GEMINI_MODEL is the optional generation override. The default is gemini-3.5-flash-lite. Embedding requests use gemini-embedding-2 for both documents and queries with outputDimensionality set to 1536. This uses the same key and can incur provider charges. The API receives texts including sampled HTML. Only scan authorized public content.
- QDRANT_URL is the cluster HTTPS REST endpoint, normally including port 6333. QDRANT_API_KEY is a database key from Qdrant Cloud → Cluster → Database API keys. Use collection-scoped write/index permission for ingestion and a read key for normal queries. Set QDRANT_COLLECTION=accesspilot_knowledge, QDRANT_VECTOR_SIZE=1536 and QDRANT_DISTANCE=Cosine. The collection must already exist with one unnamed dense vector. Mismatched configurations are rejected without replacing the collection.
- ORIGIN defaults to http://localhost:5173. PORT defaults to 4000. Production needs an HTTPS origin and approved SCAN_HOSTS. Use CROSS_SITE_COOKIE=true only for cross-site HTTPS. API_GATEWAY=true is for the optional private gateway setup only. The only frontend override is VITE_API_URL ending in /api.

## Verify

1. Rotate any previously exposed credentials before use. Set the private values in .env. Restart the API after changing them.
2. Run npm run kb:ingest once with a write key. This checks collection configuration, embeds 13 reference documents, adds missing keyword indexes and upserts stable IDs. It also tests a fresh query and filtered contrast retrieval. Repeat when knowledge changes. No client-side vector truncation or padding occurs.
3. Switch to a read key and run npm run integrations:check. This checks the database ping, collection schema, actual embedding output, retrieval and a real example.com audit with an AI repair. It does not store the audit. Missing credentials or provider failures give a nonzero exit.
4. Run npm start and npm run dev in separate terminals. Open http://localhost:5173. A successful contextual generation shows Qdrant + Gemini. Rule-based guidance remains available if the configured provider chain fails.
5. Run npm test, npm run qa and npm run build. The QA command uses an isolated local database. For an optional disposable local Qdrant storage test and W3C two-page crawl, run node qdrant-qa.mjs with Docker running. Numeric test fixtures verify the database contract only.

No cloud hosting changes are needed for these checks. The optional hosting template expects MONGODB_URI, JWT_SECRET, QDRANT_API_KEY and GEMINI_API_KEY in its secret and QdrantUrl as a parameter. Do not deploy it simply to test local integrations.
