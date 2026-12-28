---
name: verify
description: Run FridgeBook locally (embedded Postgres, API, built frontend, mocked Gemini/OpenAI) and exercise every area end to end to prove a change works.
---

# Verify FridgeBook by running it

Proves the app works by running it, without real credentials or network access to Google/OpenAI.
Scripts are in `.claude/skills/verify/scripts/`. Never use real keys; the fake ones below are fine.

## 1. Setup (embedded Postgres refuses to run as root)
```
id runner >/dev/null 2>&1 || useradd -m runner
chown -R runner "$PWD"; git config --global --add safe.directory "$PWD"
su runner -c "cd $PWD && npm ci && CI=false npm run build"
```
Checks first: `npm run test:server` (149), `CI=true npm run test:client` (99), `CI=false npm run build`, all as `runner`.

## 2. Start the stack
```
K=$PWD/.claude/skills/verify/scripts   # copy to a dir runner can read if needed
su runner -c "cd $PWD && nohup node scripts/dev-db.js > /tmp/devdb.log 2>&1 &"     # Postgres :5433
nohup node $K/mock-ai.js > /tmp/mock.log 2>&1 &                                      # fake Gemini + OpenAI on :9099
ENV="DATABASE_URL=postgres://postgres:postgres@localhost:5433/fridgebook SESSION_SECRET=throwaway-verify-secret \
 GOOGLE_CLIENT_ID=dummy GOOGLE_CLIENT_SECRET=dummy GEMINI_RECIPES_API_KEY=fake-recipes-key GEMINI_RECEIPTS_API_KEY=fake-receipts-key \
 OPENAI_API_KEY=fake-openai-key GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:9099 OPENAI_BASE_URL=http://127.0.0.1:9099/v1 NODE_OPTIONS=--trace-deprecation"
su runner -c "cd $PWD && env $ENV npm run migrate"
su runner -c "cd $PWD && env $ENV nohup node server.js > /tmp/server.log 2>&1 &"   # API :8080
nohup node $K/front.js $PWD/build > /tmp/front.log 2>&1 &                           # build + Netlify-style proxy on :3000
curl -s localhost:3000/api/health    # {"status":"ok"}
```
`GOOGLE_GEMINI_BASE_URL` / `OPENAI_BASE_URL` are read by the real `@google/genai` and `openai` SDKs, so the
upgraded SDK code runs for real against the mock. The mock logs every call at `GET :9099/_log` and can
inject errors: `/_fail/N` (503 on flash-lite only), `/_failall/N` (503 on any model), `/_bad/N` (400).

## 3. Log in without Google
`DATABASE_URL=... SESSION_SECRET=throwaway-verify-secret node $K/login.js "Name" > cookie.json` writes a user and
a session row (what Passport does after Google sign-in) and prints the signed `connect.sid` cookie.

## 4. Exercise each area
| Area (packages) | Command | Pass looks like |
|---|---|---|
| API, sessions, auth (express, express-session, passport, pg, sequelize) | `bash $K/api-check.sh cookie.json` | 200/201 on CRUD, 422 on bad input, 400 on bad JSON, 401 logged out, logout cookie has `Secure; HttpOnly; SameSite=Lax` with X-Forwarded-Proto https |
| Gemini (`@google/genai`), OpenAI (`openai`) | same script, then `GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:9099 OPENAI_BASE_URL=http://127.0.0.1:9099/v1 OPENAI_API_KEY=fake node $K/sdk-check.js $PWD` | receipt items with gluten labels, VISA line dropped; recipes with provider `web` and only cited URLs; gluten labels saved; sdk-check prints 6 PASS (fallback on 503, no fallback on 400, err.status kept, citations deduped) |
| Web UI (axios, sweetalert2, FullCalendar, React Router) | `node $K/ui.js cookie.json <shots dir>` (Playwright, Chromium preinstalled) | every step PASS; screenshots per page; no console errors except `ERR_TUNNEL_CONNECTION_FAILED` for the bootstrap CSS on cdnjs (sandbox network, not the app) |

Also check `/tmp/server.log` for `Unhandled error`, stack traces or `DeprecationWarning`.
Fail = any FAIL line, unexpected status code, missing mock call, or new server/console error.
Receipt OCR (Tesseract in the browser) is not driven here; the /scan page load and `/api/receipts/parse` are.

## 5. Stop
Stop only what you started. Before step 2, check that ports 3000, 5433, 8080 and 9099 are free. Afterwards look up the
processes with `pgrep -af "mock-ai.js|front.js|node server.js|scripts/dev-db.js"`, confirm each one runs from this clone,
and `kill -INT <pid>` it (INT lets dev-db.js shut Postgres down cleanly). Don't use `pkill -f`: it can hit someone else's dev server.
`.devdb/` keeps its data between runs. Delete it only if this run created it.
