import type { NextFunction, Request, Response } from 'express';
import { noSqlSanitizer } from '../middleware/security.js';

function runSanitizer(body: unknown = {}, query: unknown = {}, params: unknown = {}) {
  const req = { body, query, params } as unknown as Request;
  let statusCode = 200;
  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json() {
      return this;
    }
  } as unknown as Response;
  let nextCalled = false;
  noSqlSanitizer(req, res, (() => { nextCalled = true; }) as NextFunction);
  return { statusCode, nextCalled };
}

describe('NoSQL injection rejection', () => {
  it('rejects MongoDB operator keys in the body', () => {
    expect(runSanitizer({ phone: { $ne: null } })).toEqual({ statusCode: 400, nextCalled: false });
  });

  it('rejects forbidden keys in query parameters', () => {
    expect(runSanitizer({}, { role: { $where: 'true' } })).toEqual({ statusCode: 400, nextCalled: false });
  });

  it('allows ordinary request data', () => {
    expect(runSanitizer({ phone: '+919999999999' })).toEqual({ statusCode: 200, nextCalled: true });
  });
});
