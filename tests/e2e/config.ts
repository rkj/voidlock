/**
 * Shared configuration for E2E tests.
 */

// Port is env-overridable so multiple e2e workers can run in parallel.
export const E2E_PORT = Number(process.env.E2E_PORT ?? 5199);
export const E2E_URL = `http://localhost:${E2E_PORT}`;
