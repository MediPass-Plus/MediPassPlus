import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { landingRoute } from './auth-routes';
import { AuthSession } from './auth-session';

/**
 * Requires a signed-in session for the self-service profile and change-password screen (MP-57, FR-ACC-07).
 *
 * An expired access token still counts as signed in: the first API call refreshes it. Only a session with no token
 * at all is sent to login, and the attempted URL is kept so the screen opens after sign-in.
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const session = inject(AuthSession);
  const router = inject(Router);

  if (session.signedIn()) {
    return true;
  }

  return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/** Keeps the patient area inside a patient session. */
export const patientGuard = roleGuard('Patient');

/** Keeps the doctor area inside a doctor session. */
export const doctorGuard = roleGuard('Doctor');

/** Keeps the staff area inside a staff session. */
export const staffGuard = roleGuard('Staff');

/** Keeps the admin area inside an admin session. */
export const adminGuard = roleGuard('Admin');

/** Sends an already signed-in account away from login and register to its own landing screen. */
export const guestGuard: CanActivateFn = () => {
  const session = inject(AuthSession);
  const router = inject(Router);

  return session.signedIn() ? router.createUrlTree([landingRoute(session)]) : true;
};

function roleGuard(role: string): CanActivateFn {
  return (_route, state) => {
    const session = inject(AuthSession);
    const router = inject(Router);

    if (!session.signedIn()) {
      return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
    }

    if (session.hasRole(role)) {
      return true;
    }

    // A signed-in account that opens another role's area lands on the area it can actually use.
    return router.createUrlTree([landingRoute(session)]);
  };
}
