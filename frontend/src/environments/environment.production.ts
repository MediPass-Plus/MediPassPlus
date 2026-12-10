/**
 * The production environment (MP-56).
 *
 * A production build is expected to be served from the same origin as the API, so the default base URL is empty
 * and every request uses `/api/...`. If the deployment serves the frontend from a different origin, set
 * `apiBaseUrl` to that API origin and add the frontend origin to `Cors:AllowedOrigins`.
 */
export const environment = {
  production: true,
  apiBaseUrl: '',
};
