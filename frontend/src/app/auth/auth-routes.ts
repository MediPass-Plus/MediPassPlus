import { AuthSession } from './auth-session';

/**
 * The screen a signed-in account belongs on (MP-57). An account with several roles lands on the first area in this
 * order; an account with no product role falls back to the public home page.
 */
export function landingRoute(session: AuthSession): string {
  if (session.hasRole('Patient')) {
    return '/patient';
  }

  if (session.hasRole('Doctor')) {
    return '/doctor';
  }

  if (session.hasRole('Staff')) {
    return '/staff';
  }

  if (session.hasRole('Admin')) {
    return '/admin';
  }

  return '/home';
}
