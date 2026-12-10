import { HttpContextToken } from '@angular/common/http';

/**
 * Marks a request the auth interceptor must send as-is: the sign-in, registration and refresh calls, plus the
 * logout revoke, answer their own `401` and must not start a second refresh (MP-57).
 */
export const SKIP_AUTH_REFRESH = new HttpContextToken<boolean>(() => false);
