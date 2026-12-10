import { HttpContext, HttpContextToken } from '@angular/common/http';

/** Marks a request whose failure is explained inline or by a screen state instead of the global toast. */
export const SILENT_REQUEST = new HttpContextToken<boolean>(() => false);

/** Builds the context for a silent request. */
export function silentContext(): HttpContext {
  return new HttpContext().set(SILENT_REQUEST, true);
}
