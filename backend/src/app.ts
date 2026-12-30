import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { slowDown } from 'express-slow-down';
import { authRouter } from './routes/authRoutes.js';
import { tailorRouter } from './routes/tailorRoutes.js';
import { orderRouter } from './routes/orderRoutes.js';
import { customRequestRouter } from './routes/customRequestRoutes.js';
import { locationRouter } from './routes/locationRoutes.js';
import { categoryRouter } from './routes/categoryRoutes.js';
import { notificationRouter } from './routes/notificationRoutes.js';
import { adminRouter } from './routes/adminRoutes.js';
import { paymentRouter } from './routes/paymentRoutes.js';
import { reviewRouter } from './routes/reviewRoutes.js';
import { payoutRouter } from './routes/payoutRoutes.js';
import { sakhiRouter } from './routes/sakhiRoutes.js';
import { waitlistRouter } from './routes/waitlistRoutes.js';
import { requireAuth, requireRole } from './middleware/auth.js';
import { rateLimit } from './middleware/rateLimit.js';
import { requestLogger } from './config/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { noSqlSanitizer, xssSanitizer } from './middleware/security.js';
import { mongoHealthCheck } from './data/mongo.js';
import { setupSwagger } from './config/swagger.js';

function parseAllowedOrigins(value: string): Set<string> {
  const origins = value.split(',').map(origin => origin.trim()).filter(Boolean);
  if (origins.length === 0) throw new Error('ALLOWED_ORIGINS must contain at least one origin');

  for (const origin of origins) {
    if (origin.includes('*')) {
      throw new Error(`ALLOWED_ORIGINS entries must be exact HTTP(S) origins without paths or wildcards: ${origin}`);
    }

    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      throw new Error(`ALLOWED_ORIGINS contains an invalid origin: ${origin}`);
    }

    if (
      (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:')
      || parsedOrigin.origin !== origin
    ) {
      throw new Error(`ALLOWED_ORIGINS entries must be exact HTTP(S) origins without paths or wildcards: ${origin}`);
    }
  }

  return new Set(origins);
}

export function createApp(environment: { NODE_ENV: 'development' | 'test' | 'production'; ALLOWED_ORIGINS: string }) {
  const app = express();
  const trustProxy = (environment as any).TRUST_PROXY;
  app.set('trust proxy', trustProxy !== undefined && trustProxy !== ''
    ? (/^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy)
    : (environment.NODE_ENV === 'production' ? 1 : false));

  const allowedOrigins = parseAllowedOrigins(environment.ALLOWED_ORIGINS);

  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      callback(new Error('Origin not allowed'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Idempotency-Key']
  }));

  if (environment.NODE_ENV !== 'production' && (environment as any).TRUST_PROXY_DIAGNOSTICS === 'true') {
    app.get('/api/v1/debug/proxy', (req, res) => {
      res.json({
        success: true,
        ip: req.ip,
        xForwardedFor: req.get('x-forwarded-for') || null
      });
    });
  }

  app.use((req, res, next) => {
    const match = req.path.match(/\/(?:orders|sakhis|payouts|payments|users|tailors)\/([^/?]+)(?:\/|$)/i);
    const staticSegments = new Set(['me', 'generate', 'offered', 'all', 'nearby', 'designs', 'availability', 'applications', 'quote', 'razorpay', 'order', 'earnings']);
    if (match && !staticSegments.has(match[1].toLowerCase()) && !mongoose.isValidObjectId(match[1])) {
      res.status(400).json({ success: false, message: 'Invalid id.', code: 'INVALID_ID' });
      return;
    }
    next();
  });

  app.use(requestLogger);
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'same-site' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"]
      }
    }
  }));

  app.use(cookieParser());
  app.use(express.json({
    limit: '100kb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    }
  }));
  app.use(noSqlSanitizer);
  app.use(xssSanitizer);

  const testApiLimit = rateLimit(10_000, 60_000);
  const productionApiLimit = rateLimit(300, 60_000);
  app.use('/api', (req, res, next) => {
    if (environment.NODE_ENV === 'test' && req.get('x-sakhi-real-rate-limit') !== '1') {
      testApiLimit(req, res, next);
      return;
    }
    productionApiLimit(req, res, next);
  });
  app.use('/api/v1/auth', slowDown({
    windowMs: 15 * 60_000,
    delayAfter: 5,
    delayMs: () => 250
  }));
  app.use('/api/v1/auth/login', rateLimit(10, 15 * 60_000));
  app.use('/api/v1/auth/admin/login', rateLimit(10, 15 * 60_000));
  app.use('/api/v1/auth/register', rateLimit(10, 60 * 60_000));
  const productionVerifyOtpLimit = rateLimit(20, 15 * 60_000);
  app.use('/api/v1/auth/verify-otp', (req, res, next) => {
    if (environment.NODE_ENV === 'test' && req.get('x-sakhi-real-rate-limit') !== '1') {
      testApiLimit(req, res, next);
      return;
    }
    productionVerifyOtpLimit(req, res, next);
  });


  app.get('/', (_req, res) => {
    res.json({
      success: true,
      service: 'SakhiSilai',
      tagline: 'Ghar Se Hunar, Apni Kamai.',
      healthCheck: '/health'
    });
  });

  app.get('/health', async (_req, res, next) => {
    try {
      const databaseReady = await mongoHealthCheck();
      if (!databaseReady) throw new Error('Database unavailable');
      res.json({
        success: true,
        status: 'ok',
        database: 'MongoDB',
        db: true,
        timestamp: new Date().toISOString()
      });
    } catch {
      res.status(503).json({
        success: false,
        status: 'error',
        database: 'unavailable',
        code: 'DATABASE_UNAVAILABLE',
        timestamp: new Date().toISOString()
      });
    }
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/tailors', tailorRouter);
  app.use('/api/v1/orders', requireAuth, orderRouter);
  app.use('/api/v1/custom-requests', requireAuth, customRequestRouter);
  app.use('/api/v1/locations', locationRouter);
  app.use('/api/v1/categories', categoryRouter);
  app.use('/api/v1/services', categoryRouter);
  app.use('/api/v1/notifications', requireAuth, notificationRouter);
  app.use('/api/v1/admin', requireAuth, requireRole('admin'), adminRouter);
  app.use('/api/v1/payments', paymentRouter);
  app.use('/api/v1/reviews', reviewRouter);
  app.use('/api/v1/payouts', payoutRouter);
  app.use('/api/v1/sakhis', sakhiRouter);
  app.use('/api/v1/waitlist', waitlistRouter);

  if (environment.NODE_ENV !== 'production') {
    setupSwagger(app, (environment as { TRUST_PROXY_DIAGNOSTICS?: string }).TRUST_PROXY_DIAGNOSTICS === 'true');
  }
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
