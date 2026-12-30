import pino from 'pino';
import { randomUUID } from 'crypto';
import type { Request, RequestHandler, Response } from 'express';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.cookies.refreshToken',
      'req.body.password',
      'req.body.currentPassword',
      'req.body.newPassword',
      'req.body.otp',
      'req.body.code',
      'req.body.refreshToken',
      'req.body.phone',
      'req.body.email'
    ],
    censor: '[REDACTED]'
  }
});

export const requestLogger: RequestHandler = (req: Request, res: Response, next) => {
  const requestId = req.get('x-request-id') || randomUUID();
  res.setHeader('x-request-id', requestId);
  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    logger.info({
      event: 'http_request',
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs)
    });
  });

  next();
};
