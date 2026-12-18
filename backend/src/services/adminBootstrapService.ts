import { User } from '../models/User.js';
import { hashPassword } from '../middleware/auth.js';

export interface InitialAdminCredentials {
  name: string;
  email: string;
  password: string;
}

export type AdminBootstrapResult = 'created' | 'already-exists' | 'skipped';

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error &&
    (error as { code?: number }).code === 11000;
}

export async function bootstrapInitialAdmin(
  credentials?: InitialAdminCredentials
): Promise<AdminBootstrapResult> {
  if (!credentials) return 'skipped';

  const email = credentials.email.trim().toLowerCase();
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    if (existingUser.role !== 'admin') {
      throw new Error('Configured initial admin email is already used by a non-admin account');
    }
    return 'already-exists';
  }

  const passwordHash = await hashPassword(credentials.password);
  try {
    await User.create({
      name: credentials.name.trim(),
      email,
      passwordHash,
      role: 'admin',
      isActive: true,
      isBlocked: false,
      language: 'hi'
    });
    return 'created';
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;

    const racedUser = await User.findOne({ email });
    if (racedUser?.role === 'admin') return 'already-exists';
    if (racedUser) {
      throw new Error('Configured initial admin email is already used by a non-admin account');
    }
    throw error;
  }
}
