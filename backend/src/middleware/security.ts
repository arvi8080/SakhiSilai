import type { RequestHandler } from 'express';

function sanitizeValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
      .replace(/<[^>]*>/g, '')
      .replace(/[<>]/g, '')
      .slice(0, 20_000);
  }
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, sanitizeValue(nested)])
    );
  }
  return value;
}

function containsForbiddenKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsForbiddenKey);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, nested]) =>
    key.includes('$') || key.includes('.') || containsForbiddenKey(nested)
  );
}

export const noSqlSanitizer: RequestHandler = (req, res, next) => {
  if (containsForbiddenKey(req.body) ||
      containsForbiddenKey(req.query) ||
      containsForbiddenKey(req.params)) {
    res.status(400).json({
      success: false,
      message: 'Invalid request syntax.',
      code: 'INVALID_SYNTAX'
    });
    return;
  }
  next();
};

export const xssSanitizer: RequestHandler = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  next();
};
