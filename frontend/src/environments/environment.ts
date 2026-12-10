/**
 * The development environment (MP-56).
 *
 * The Angular dev server runs on http://localhost:4200 and calls the API on http://localhost:5114. The API's
 * `Cors:AllowedOrigins` must name the Angular origin; this is the mechanism P5 / MP-51 chose, not a dev-server
 * proxy.
 */
export const environment = {
  production: false,
  apiBaseUrl: 'http://localhost:5114',
};
