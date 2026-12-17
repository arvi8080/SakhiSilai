# SakhiSilai

SakhiSilai is a mobile-first marketplace for stitching orders between customers and rural women home-tailors (Sakhis).

## Stack

- React, TypeScript, Vite, Tailwind CSS
- Node.js, Express 5, TypeScript
- MongoDB Atlas or MongoDB 8
- Mongoose, Zod, Pino, JWT, bcrypt

## Repository layout

- `frontend/` - customer, Sakhi, and admin UI
- `backend/` - versioned REST API
- `docker-compose.yml` - local MongoDB and application services
- `render.yaml` - Render backend deployment
- `k8s/` - Kubernetes deployment manifests

## Local setup

Prerequisites: Node.js 24 and MongoDB 8 or MongoDB Atlas.

Backend:

```powershell
cd C:\SakhiSilai\backend
copy .env.example .env
npm install
npm run dev
```

Set `MONGO_URI` and a JWT secret of at least 32 characters in `backend/.env`.

Frontend:

```powershell
cd C:\SakhiSilai\frontend
copy .env.example .env.local
npm install
npm run dev
```

## Seed data

From `backend/`:

```powershell
npm run seed
```

This creates a development admin, six services, and two approved Sakhi profiles. Change `SEED_ADMIN_PASSWORD` before seeding a real environment.

## Tests

```powershell
cd C:\SakhiSilai\backend
npm run build
npm test
npm audit --omit=dev

cd C:\SakhiSilai\frontend
npm run build
npm test
npm audit --omit=dev
```

## API

Health:

- `GET /health`

Versioned base: `/api/v1`

- Auth: `/auth/request-otp`, `/auth/verify-otp`, `/auth/admin/login`, `/auth/refresh`, `/auth/logout`, `/auth/logout-everywhere`, `/auth/me`
- Services: `/services`
- Orders: `/orders`, `/orders/:id/cancel`, `/orders/:id/assign`, `/orders/:id/accept`, `/orders/:id/reject`, `/orders/:id/status`
- Sakhis: `/sakhis`, `/sakhis/me`, `/sakhis/:id/approval`, `/sakhis/:id/block`
- Reviews: `/reviews`
- Payouts: `/payouts/generate`, `/payouts/:id/paid`, `/payouts/me`

## MongoDB Atlas

1. Create an M0 cluster.
2. Create a dedicated database user with read/write access only to the SakhiSilai database.
3. Allow the Render service IP or configure an Atlas network allowlist.
4. Set `MONGO_URI` to a least-privilege SRV connection string.
5. Enable Atlas backups and alerting.

## Render

1. Create a new web service from `render.yaml`.
2. Set `MONGO_URI`, `JWT_SECRET`, `ALLOWED_ORIGINS`, and payment secrets.
3. Use `/health` as the health check path.
4. Deploy the frontend to Vercel or Netlify with `VITE_API_URL=https://<backend>/api/v1`.

## Docker

```powershell
cd C:\SakhiSilai
docker compose up --build
```

Docker validation requires Docker Desktop or Docker Engine. The compose file provides MongoDB 8, the backend, and the frontend.

## Known limitations

- The OTP console provider must be replaced with a real SMS provider.
- Password recovery is not implemented.
- Hosted image upload is not implemented; only HTTPS reference URLs are accepted.
- Live payment settlement requires provider credentials and a verified production setup.
