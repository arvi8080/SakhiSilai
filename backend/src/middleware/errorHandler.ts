import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    success: false,
    message: 'API endpoint not found',
    code: 'NOT_FOUND'
  });
};

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const requestId = res.getHeader('x-request-id');

  if (error instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: error.flatten(),
      requestId
    });
    return;
  }

  logger.error({
    event: 'request_error',
    requestId,
    method: req.method,
    path: req.path,
    err: error
  });

  const status = error.message.includes('Origin not allowed') ? 403 : 500;
  res.status(status).json({
    success: false,
    message: status === 403 ? 'Origin not allowed' : 'Internal server error',
    code: status === 403 ? 'FORBIDDEN_ORIGIN' : 'INTERNAL_ERROR',
    requestId
  });
};
