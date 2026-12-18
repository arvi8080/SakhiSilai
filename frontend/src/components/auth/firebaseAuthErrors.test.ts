import { afterEach, describe, expect, it, vi } from 'vitest';
import { firebaseErrorMessage, logFirebaseAuthError } from './firebaseAuthErrors';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('firebase phone-auth errors', () => {
  it('identifies the frontend project for operation-not-allowed', () => {
    const message = firebaseErrorMessage(
      { code: 'auth/operation-not-allowed' },
      'sakhisilai-production'
    );

    expect(message).toContain('sakhisilai-production');
    expect(message).toContain('Verify Phone is enabled in that exact project');
    expect(message).not.toBe('Phone sign-in is not enabled in Firebase.');
  });

  it('logs diagnostic fields without logging error messages or credentials', () => {
    const logger = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const secret = 'sensitive-id-token';
    const error = Object.assign(new Error(secret), {
      code: 'auth/operation-not-allowed',
      credential: secret
    });

    logFirebaseAuthError(error, 'send-otp', 'sakhisilai-production');

    expect(logger).toHaveBeenCalledWith('[PhoneAuth] Phone authentication flow failed', {
      stage: 'send-otp',
      projectId: 'sakhisilai-production',
      code: 'auth/operation-not-allowed',
      errorName: 'Error'
    });
    expect(JSON.stringify(logger.mock.calls)).not.toContain(secret);
  });
});
