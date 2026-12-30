# SakhiSilai staging deployment guide

This guide is for staging validation, not real users.

## 1. MongoDB Atlas

1. Create an Atlas project and cluster. The free tier is suitable for staging only.
2. Create separate databases in separate connection targets where practical: for example `sakhisilai_staging` and `sakhisilai_production`. Do not use the staging database for production.
3. Create a database user per environment with a strong random password and the minimum required Atlas/database role. Do not use an account password in source code.
4. In Atlas Network Access, add the outbound IPs or provider-approved network entries for Render. Avoid broad temporary `0.0.0.0/0` access except for controlled setup.
5. Copy the SRV connection string, set the database name to `sakhisilai_staging`, and configure it as Render `MONGO_URI`.
6. Run `npm run db:indexes` against staging once application connectivity is confirmed.

The free Atlas tier has no application-managed automatic backup/restore guarantee. Configure and operate a backup routine separately; do not rely on the free tier for recovery.

## 2. Render

1. Create a Render Web Service from this repository.
2. Select `backend` as the root directory and use the included `render.yaml` or these settings:
   - Build: `npm ci --include=dev && npm run build && npm prune --omit=dev`
   - Start: `npm start`
   - Health: `/health`
   - Runtime: Node
3. Set `NODE_ENV=production`.
4. Set the environment variables in the table below. In particular, use `MONGO_URI` (not `MONGODB_URI`) and configure all three Firebase Admin credentials. Firebase Phone Auth does not use `OTP_PROVIDER`; with `console`, phone-based password recovery and the legacy `POST /api/v1/auth/request-otp` route are disabled in production. Configure Twilio or MSG91 to enable password recovery by SMS. Secrets must be set in Render with sync disabled.
5. Deploy and verify `/health` reports `db: true`.

The Dockerfile is at [backend/Dockerfile](/C:/SakhiSilai/backend/Dockerfile). It is available for platforms that build container images. Render can use its native Node service settings as configured.

## 3. Vercel

1. Create/import the `frontend` project.
2. Set the build to the repository's Vite defaults (`npm run build`, `dist`).
3. Open [frontend/vercel.json](/C:/SakhiSilai/frontend/vercel.json). Replace `https://REPLACE-WITH-RENDER-BACKEND-URL.example` with the actual Render HTTPS origin, for example `https://your-service.onrender.com`, and redeploy.
   - This placeholder must not be used in a deployed staging environment.
   - The `/api` rewrite and SPA fallback are intentionally kept in the file.
4. Set `ALLOWED_ORIGINS` on Render to the comma-separated, exact Vercel origins (no spaces, paths, or trailing slashes). For the current production and preview deployments, use:
   `https://sakhisilai.vercel.app,https://sakhisilai-kp5h2qqke-arvindprajapatijan86-gmailcoms-projects.vercel.app`
   Add each new preview deployment's full origin explicitly; wildcard domains and `*` are not supported.
5. In **Vercel → Project → Settings → Environment Variables**, add the four Firebase web-app variables listed below to every environment where the frontend is deployed (Production and Preview, as applicable). Get their values from **Firebase Console → Project settings → General → Your apps → Web app config**. Because Vite embeds `VITE_*` values at build time, redeploy the frontend after adding or changing them. Add the Vercel production/preview domains to Firebase Authentication's authorized domains.

## 4. Firebase phone authentication

1. In Firebase Console, select the same Firebase project where Phone sign-in is enabled and register the Vite web app. Copy that web app's API key, Auth domain, project ID, and app ID into the frontend settings below. The frontend `VITE_FIREBASE_PROJECT_ID` must match the project whose Authentication settings you are checking.
2. In **Authentication → Sign-in method**, enable **Phone**. Confirm that SMS is allowed for India and add Firebase test phone numbers for development/CI to avoid real SMS charges.
3. In **Authentication → Settings → Authorized domains**, add `localhost` and the exact Vercel production and preview domains that will host the app.
4. The frontend uses Firebase Phone Auth's reCAPTCHA verifier. Do not disable Firebase's abuse protection. Firebase issues and verifies the OTP; the backend accepts only a Firebase ID token and derives the phone number from its verified claims.
5. Create a dedicated Firebase service account for the backend. Set the project ID, service-account email, and private key on Render. Grant only the Firebase Authentication permissions needed for token and revocation checks. Never put this service-account private key in Vercel, the frontend, Git, or chat.
6. For Render's `FIREBASE_PRIVATE_KEY`, paste the service-account PEM key; if entering it as one line, keep newlines escaped as `\n`. The backend converts these escaped newlines before initializing Firebase Admin.

### Firebase environment variables

Add these exact names in Vercel. All four must be non-empty or the UI will show “Phone OTP is unavailable until Firebase web settings are configured.” These are client web-app settings; never put the Firebase Admin service-account private key in Vercel.

| Variable | Where | Value |
|---|---|---|
| `VITE_FIREBASE_API_KEY` | Vercel and local `frontend/.env.local` | Firebase web-app API key (restrict it to your app domains/APIs) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Vercel and local `frontend/.env.local` | Firebase project Auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Vercel and local `frontend/.env.local` | Firebase project ID |
| `VITE_FIREBASE_APP_ID` | Vercel and local `frontend/.env.local` | Firebase web-app ID |
| `FIREBASE_PROJECT_ID` | Render and local `backend/.env` | Firebase project ID |
| `FIREBASE_CLIENT_EMAIL` | Render and local `backend/.env` | Backend service-account email |
| `FIREBASE_PRIVATE_KEY` | Render and local `backend/.env` | Backend service-account private key; secret |

Set Vercel `VITE_API_URL` to `https://sakhisilai.onrender.com/api/v1`. The frontend appends `/api/v1` when given only the backend origin, or uses the supplied API base when it already ends in `/api/v1`. Frontend `VITE_*` settings are included in the public build; only Firebase web-app settings belong there. Firebase Admin credentials must remain backend-only.

## 5. Environment variables

| Variable | Server/.env.example | Staging requirement |
|---|---|---|
| NODE_ENV | yes | `production` |
| PORT | yes | Render supplies/uses the platform port |
| MONGO_URI | yes | Staging Atlas SRV URI; secret. The backend does not read `MONGODB_URI`. |
| FIREBASE_PROJECT_ID | conditional | Firebase project ID used by the backend |
| FIREBASE_CLIENT_EMAIL | conditional | Firebase Admin service-account email |
| FIREBASE_PRIVATE_KEY | conditional; secret | Firebase Admin private key; escape newlines as `\n` if needed |
| JWT_SECRET | yes | Random 32+ character secret |
| ADMIN_NAME | yes | Initial admin display name |
| ADMIN_EMAIL | yes | Initial admin email; used to locate the one-time bootstrap account |
| ADMIN_PASSWORD | yes; secret | Initial admin password, 12–128 characters; never returned or logged |
| ALLOWED_ORIGINS | yes | Exact HTTP(S) frontend origins, comma-separated with no spaces or paths; production and current preview: `https://sakhisilai.vercel.app,https://sakhisilai-kp5h2qqke-arvindprajapatijan86-gmailcoms-projects.vercel.app` |
| COMMISSION_PERCENT | yes | Staging value |
| LOG_LEVEL | yes | Usually `info` |
| OTP_PROVIDER | yes | Required in production (`twilio` or `msg91`; `console` is rejected at startup in production) |
| TWILIO_ACCOUNT_SID | conditional | Twilio SID |
| TWILIO_AUTH_TOKEN | conditional; secret | Twilio token |
| TWILIO_FROM_NUMBER | conditional | Twilio SMS origin |
| TWILIO_WHATSAPP_FROM | optional | WhatsApp origin |
| MSG91_AUTH_KEY | conditional; secret | MSG91 key |
| MSG91_TEMPLATE_ID | conditional | MSG91 template |
| MSG91_SENDER_ID | conditional | MSG91 sender |
| NOTIFICATION_PROVIDER | yes | Provider or `console` |
| RAZORPAY_ENABLED | yes | `false` unless test/live integration is configured |
| RAZORPAY_LIVE_MODE | yes | `false` (forces Razorpay test keys; live `rzp_live_*` keys are rejected unless explicitly `true`) |
| RAZORPAY_KEY_ID | conditional | Razorpay public key |
| RAZORPAY_KEY_SECRET | conditional; secret | Razorpay secret |
| RAZORPAY_WEBHOOK_SECRET | conditional; secret | Razorpay webhook secret |
| SENTRY_DSN | optional; secret | Sentry DSN |
| TRUST_PROXY | optional | Set from diagnostics below |
| TRUST_PROXY_DIAGNOSTICS | yes | `true` only in non-production while diagnosing (`/api/v1/debug/*` and `/api-docs` are always disabled in production) |

## 6. Trust-proxy diagnostics

For a temporary diagnostic deployment:

1. Set `TRUST_PROXY_DIAGNOSTICS=true`.
2. Set `TRUST_PROXY` to an initial value if known (Render commonly needs the platform hop configured safely; do not copy a result without checking provider topology).
3. From a phone/browser and a second network/device, request:
   `https://<render-host>/api/v1/debug/proxy`
4. Record `req.ip` and `xForwardedFor` for both devices.
5. Set `TRUST_PROXY` according to the observed topology, then set `TRUST_PROXY_DIAGNOSTICS=false`.

Possible values include `1` (one trusted proxy hop) or a provider-specific address/subnet/name where Express supports it. Prefer the narrowest topology that makes `req.ip` represent the actual client. Redeploy after changing the setting.

## 7. Initial admin account

The backend creates the initial admin automatically after connecting to MongoDB if `ADMIN_EMAIL` does not already belong to a user. Set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in Render before deploying. The password must be 12–128 characters and is stored only as a bcrypt hash. Subsequent startups leave an existing admin account and password unchanged. If the configured email already belongs to a non-admin account, startup fails instead of promoting that account.

The admin signs in through the existing email/password login form. The account receives the existing `admin` role and uses the existing admin authorization middleware. The `seed` script now seeds reference data only; it no longer creates or resets an admin password.

## 8. Smoke-test checklist

For staging only:

- [ ] `/health` returns 200 and `db: true`.
- [ ] Register/request OTP and verify a live SMS OTP.
- [ ] Refresh/reload keeps login.
- [ ] Create an order.
- [ ] Assign the order.
- [ ] Complete assigned/accepted/stitching/ready/delivered/completed transitions.
- [ ] Generate payout and mark paid where configured.
- [ ] Switch language and reload.
- [ ] Check login and data from two devices.
- [ ] Check proxy diagnostics from two devices and networks.
- [ ] Verify Vercel SPA routes reload successfully.
- [ ] Verify CORS only allows configured origins.

## 9. Backups and restore

The free Atlas tier has no automatic backups (Atlas free tier has no automatic backups suitable for a production recovery guarantee).

Create a dump:

```sh
cd backend
MONGO_URI='<URI>' npm run backup -- ./backups/staging-YYYY-MM-DD
```

The backup command reads `MONGO_URI` and does not print it. `mongodump` must be installed and available on `PATH`.

Restore into a separate recovery database only after inspection:

```sh
MONGO_URI='<recovery URI>' npm run db:restore -- ./backups/staging-YYYY-MM-DD
```

Restore is destructive (`--drop`) and should be rehearsed before production use.

## 10. Rollback

1. In Render, redeploy the previous known-good commit/container.
2. In Vercel, promote the previous deployment.
3. Confirm environment variables and origins.
4. Restore database data only when the bad deployment actually changed persistent data; otherwise do not restore.
5. If secrets changed, revoke/rotate old provider, Atlas, JWT, and Razorpay credentials and invalidate affected sessions.

## 11. Secret rotation

Rotate MongoDB database users, `JWT_SECRET`, admin password, SMS providers, and Razorpay secrets individually. Deploy the new values, verify health/login, revoke the old versions, and force session invalidation where signing/session secrets changed.

## 12. Local replica set

```text
mongod --dbpath C:\mongo-rs-data --replSet rs0 --port 27017 --bind_ip 127.0.0.1
mongosh "mongodb://127.0.0.1:27017/admin" --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"
```

Set `TEST_MONGO_URI` to a URI ending in `/sakhisilai_test?...` and run `npm test`.
