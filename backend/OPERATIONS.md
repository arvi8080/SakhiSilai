# Production Operations

## Required Configuration

Set these values in the hosting provider's secret/configuration store. Do not commit them:

- `JWT_SECRET`: at least 32 random characters. Rotating it invalidates all active access tokens.
- `ALLOWED_ORIGINS`: comma-separated exact HTTP(S) frontend origins (no paths, wildcards, or trailing slashes), including approved preview origins only. Add each preview deployment's full Vercel origin explicitly.
- `MONGO_URI`: MongoDB Atlas or self-hosted MongoDB connection string.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`: test keys in staging and live keys in production.
- `COMMISSION_PERCENT`: default commission, between 0 and 100; defaults to 0. A saved `CommissionConfig` takes precedence. For a zero-commission deployment, an administrator can set the persisted value with `PUT /api/v1/categories/commission` and `{"percent":0}`.
- `SEED_ADMIN_PASSWORD`: temporary seed credential; rotate or remove after provisioning.

Configure the Razorpay webhook URL as `/api/payments/razorpay/webhook` and subscribe to `payment.captured`. Copy the webhook signing secret into `RAZORPAY_WEBHOOK_SECRET`. Verify the account's capture and settlement configuration before enabling live keys.

## Authentication

Run the service once to initialize the database, then provision the first administrator from the backend directory with `ADMIN_EMAIL`, `ADMIN_PHONE`, and a unique `ADMIN_PASSWORD` of at least 12 characters in the environment, followed by `npm run create-admin`. Never place the password in shell history or source control. New customer registration is enabled; password recovery intentionally remains unavailable until a verified email/SMS delivery provider is configured.

## Load Testing

Run `k6 run backend/loadtest/orders.js` only against an isolated staging deployment with a dedicated customer access token and a staging tailor ID. Supply `BASE_URL`, `AUTH_TOKEN`, and `TAILOR_ID` as environment variables. The scenario writes real staging orders; clean that dataset after the run. The thresholds are initial targets, not a service-level guarantee. Record peak request rate, p95/p99 latency, error rate, CPU, memory, database latency, and disk queue/write latency. Do not point the script at production.

## Backup and Recovery

Schedule MongoDB backups through your Atlas cluster or your MongoDB backup provider. Export critical collections when an additional offline copy is required. Verify restores in a separate environment before production recovery.

For recovery, stop the backend, restore the MongoDB snapshot or backup into the target database, start the backend, and verify `/health`, user login, order listing, and a test order before routing customer traffic back.

## Scaling and Deployment Gate

The MongoDB deployment should use Atlas or a managed replica set with automated backups, point-in-time recovery, least-privilege credentials, network allowlists, and monitoring alerts. Configure deployment secrets, webhook delivery, TLS, rollback, and restore drills before switching Razorpay to live mode.