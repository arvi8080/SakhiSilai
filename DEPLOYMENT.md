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
   - Build: `npm ci`
   - Start: `npm start`
   - Health: `/health`
   - Runtime: Node
3. Set `NODE_ENV=production`.
4. Set the environment variables in the table below. Secrets must be set in Render with sync disabled.
5. Deploy and verify `/health` reports `db: true`.

The Dockerfile is at [backend/Dockerfile](/C:/SakhiSilai/backend/Dockerfile). It is available for platforms that build container images. Render can use its native Node service settings as configured.

## 3. Vercel

1. Create/import the `frontend` project.
2. Set the build to the repository's Vite defaults (`npm run build`, `dist`).
3. Open [frontend/vercel.json](/C:/SakhiSilai/frontend/vercel.json). Replace `https://REPLACE-WITH-RENDER-BACKEND-URL.example` with the actual Render HTTPS origin, for example `https://your-service.onrender.com`, and redeploy.
   - This placeholder must not be used in a deployed staging environment.
   - The `/api` rewrite and SPA fallback are intentionally kept in the file.
4. Set `ALLOWED_ORIGINS` on Render to the exact Vercel staging origin, including scheme and no trailing slash.

## 4. Environment variables

| Variable | Server/.env.example | Staging requirement |
|---|---|---|
| NODE_ENV | yes | `production` |
| PORT | yes | Render supplies/uses the platform port |
| MONGO_URI | yes | Staging Atlas SRV URI; secret |
| JWT_SECRET | yes | Random 32+ character secret |
| ALLOWED_ORIGINS | yes | Exact Vercel origin(s), comma-separated |
| COMMISSION_PERCENT | yes | Staging value |
| LOG_LEVEL | yes | Usually `info` |
| OTP_PROVIDER | yes | `twilio` or `msg91`; `console` refuses production startup |
| TWILIO_ACCOUNT_SID | conditional | Twilio SID |
| TWILIO_AUTH_TOKEN | conditional; secret | Twilio token |
| TWILIO_FROM_NUMBER | conditional | Twilio SMS origin |
| TWILIO_WHATSAPP_FROM | optional | WhatsApp origin |
| MSG91_AUTH_KEY | conditional; secret | MSG91 key |
| MSG91_TEMPLATE_ID | conditional | MSG91 template |
| MSG91_SENDER_ID | conditional | MSG91 sender |
| NOTIFICATION_PROVIDER | yes | Provider or `console` |
| RAZORPAY_ENABLED | yes | `false` unless live integration is configured |
| RAZORPAY_KEY_ID | conditional | Razorpay public key |
| RAZORPAY_KEY_SECRET | conditional; secret | Razorpay secret |
| RAZORPAY_WEBHOOK_SECRET | conditional; secret | Razorpay webhook secret |
| SENTRY_DSN | optional; secret | Sentry DSN |
| SEED_ADMIN_PASSWORD | yes | Initial admin password; secret |
| TRUST_PROXY | optional | Set from diagnostics below |
| TRUST_PROXY_DIAGNOSTICS | yes | `true` only while diagnosing; `false` otherwise |

## 5. Trust-proxy diagnostics

For a temporary diagnostic deployment:

1. Set `TRUST_PROXY_DIAGNOSTICS=true`.
2. Set `TRUST_PROXY` to an initial value if known (Render commonly needs the platform hop configured safely; do not copy a result without checking provider topology).
3. From a phone/browser and a second network/device, request:
   `https://<render-host>/api/v1/debug/proxy`
4. Record `req.ip` and `xForwardedFor` for both devices.
5. Set `TRUST_PROXY` according to the observed topology, then set `TRUST_PROXY_DIAGNOSTICS=false`.

Possible values include `1` (one trusted proxy hop) or a provider-specific address/subnet/name where Express supports it. Prefer the narrowest topology that makes `req.ip` represent the actual client. Redeploy after changing the setting.

## 6. First admin

The seed creates an admin and reference services; it does not create demo users.

Run only in a controlled staging job/container:

```sh
cd backend
MONGO_URI='<staging Atlas URI>' \
NODE_ENV=production \
SEED_ADMIN_PASSWORD='<strong random value>' \
npm run seed
```

Remove or protect `SEED_ADMIN_PASSWORD` after the admin is provisioned and rotate the password if it may have been exposed.

## 7. Smoke-test checklist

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

## 8. Backups and restore

The free Atlas tier has no automatic backups suitable for a production recovery guarantee.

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

## 9. Rollback

1. In Render, redeploy the previous known-good commit/container.
2. In Vercel, promote the previous deployment.
3. Confirm environment variables and origins.
4. Restore database data only when the bad deployment actually changed persistent data; otherwise do not restore.
5. If secrets changed, revoke/rotate old provider, Atlas, JWT, and Razorpay credentials and invalidate affected sessions.

## 10. Secret rotation

Rotate MongoDB database users, `JWT_SECRET`, admin password, SMS providers, and Razorpay secrets individually. Deploy the new values, verify health/login, revoke the old versions, and force session invalidation where signing/session secrets changed.

## 11. Local replica set

```text
mongod --dbpath C:\mongo-rs-data --replSet rs0 --port 27017 --bind_ip 127.0.0.1
mongosh "mongodb://127.0.0.1:27017/admin" --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"
```

Set `TEST_MONGO_URI` to a URI ending in `/sakhisilai_test?...` and run `npm test`.
