export enum AuthProvider {
  TESLA = 'tesla',
  GOOGLE = 'google',
  APPLE = 'apple',
  CONNECT = 'connect',
}

// `state` carries only what the return needs besides the flow, which is in the
// snapshot `flowRef` names (flowSnapshot.ts). A return without that snapshot
// isn't trusted, so nothing else would be read from `state` anyway.
interface AuthUrlParams {
  provider: AuthProvider;
  referrer?: string;
  flowRef: string;
}

export function constructAuthUrl(params: AuthUrlParams): string {
  switch (params.provider) {
    case AuthProvider.GOOGLE:
      return getEmailAuthUrl(params);
    case AuthProvider.APPLE:
      return getEmailAuthUrl(params);
    default:
      throw new Error(`Unsupported provider: ${params.provider}`);
  }
}

function buildStateParams(params: AuthUrlParams): Record<string, unknown> {
  return {
    provider: params.provider,
    flowRef: params.flowRef,
    referrer: params.referrer ?? document.referrer,
  };
}

export const getOAuthRedirectUri = () => {
  return process.env.REACT_APP_ENVIRONMENT === 'prod'
    ? 'https://login.dimo.org'
    : 'https://login.dev.dimo.org';
};

function getEmailAuthUrl(params: AuthUrlParams): string {
  const stateParams = buildStateParams(params);
  return `${process.env.REACT_APP_DIMO_AUTH_URL}/auth/${params.provider}
    ?client_id=login-with-dimo
    &redirect_uri=${getOAuthRedirectUri()}
    &response_type=code
    &scope=openid%20email
    &state=${encodeURIComponent(JSON.stringify(stateParams))}`.replace(/\s+/g, '');
}
