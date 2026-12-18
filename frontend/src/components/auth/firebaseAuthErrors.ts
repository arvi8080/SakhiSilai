function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
}

export function firebaseErrorMessage(error: unknown, projectId?: string): string {
  const code = getErrorCode(error);
  if (code === 'auth/invalid-phone-number') return 'Enter a valid Indian mobile number.';
  if (code === 'auth/invalid-verification-code') return 'The OTP is incorrect. Check it and try again.';
  if (code === 'auth/code-expired' || code === 'auth/session-expired' || code === 'auth/invalid-verification-id') {
    return 'This OTP has expired. Request a new code.';
  }
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait before trying again.';
  if (code === 'auth/quota-exceeded') return 'SMS verification is temporarily unavailable. Please try again later.';
  if (code === 'auth/network-request-failed') return 'Network error. Check your connection and try again.';
  if (code === 'auth/captcha-check-failed' || code?.startsWith('auth/recaptcha-')) return 'reCAPTCHA verification failed. Please try again.';
  if (code === 'auth/unauthorized-domain') return 'This website domain is not authorized for Firebase Authentication.';
  if (code === 'auth/invalid-api-key' || code === 'auth/app-not-authorized') {
    return 'Firebase rejected this web app configuration. Check the frontend Firebase settings for this deployment.';
  }
  if (code === 'auth/operation-not-allowed') {
    const project = projectId ? ` “${projectId}”` : '';
    return `Firebase rejected phone sign-in for frontend project${project}. Verify Phone is enabled in that exact project and that this deployment uses its web app configuration.`;
  }
  if (code === 'app/project-mismatch') {
    return 'The Firebase app is initialized for a different project than this frontend configuration. Reload the page after correcting the deployment settings.';
  }
  return 'Could not verify this phone number. Please try again.';
}

export function logFirebaseAuthError(error: unknown, stage: string, projectId?: string): void {
  const code = getErrorCode(error);
  console.error('[PhoneAuth] Phone authentication flow failed', {
    stage,
    projectId: projectId || 'unconfigured',
    ...(code ? { code } : {}),
    ...(error instanceof Error ? { errorName: error.name } : {})
  });
}
