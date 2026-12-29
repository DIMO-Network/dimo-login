/** dimo-app-backend, as the build sets it, or the environment's own. */
export const appBackendUrl = () =>
  process.env.REACT_APP_APP_BACKEND_URL ||
  (process.env.REACT_APP_ENVIRONMENT === 'prod'
    ? 'https://api.dimo.co'
    : 'https://api.dev.dimo.co');
