# Security Checklist

## Before deployment

- [ ] Generate unique `JWT_SECRET` values of at least 32 characters.
- [ ] Set exact `ALLOWED_ORIGINS`; never use wildcard CORS.
- [ ] Set `MONGO_URI` with a least-privilege database user.
- [ ] Enable MongoDB Atlas network restrictions and backups.
- [ ] Replace the development OTP provider with a real SMS provider.
- [ ] Remove or rotate seed credentials before production.
- [ ] Set `NODE_ENV=production` and verify Secure cookies.
- [ ] Configure HTTPS on every public endpoint.
- [ ] Validate all request bodies and query parameters.
- [ ] Verify role checks and ownership checks on every protected endpoint.
- [ ] Verify refresh-token family rotation and logout everywhere.
- [ ] Configure payment webhook signatures and secrets.
- [ ] Store uploaded image URLs only and validate allowed hosts.
- [ ] Run dependency audits and resolve critical findings.
- [ ] Add request rate limits and monitoring alerts.
- [ ] Confirm audit logs do not contain secrets or full phone numbers.
- [ ] Test backup restore and rollback procedures.

## Before live payments

- [ ] Complete Razorpay account activation and settlement review.
- [ ] Verify webhook replay protection and idempotency.
- [ ] Reconcile completed orders, payouts, and provider captures.
- [ ] Add fraud monitoring and dispute procedures.
- [ ] Complete legal, privacy, and data-retention review.
