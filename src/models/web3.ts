export interface GenerateChallengeParams {
  clientId: string | null;
  domain: string;
  scope: string;
  address: string;
  /** Copied by dex into the token's `nonce` claim, under its signature. */
  nonce?: string;
}

export interface SubmitChallengeParams {
  clientId: string | null;
  domain: string;
  state: string;
  signature: string;
}

export interface SubmitCodeExchangeParams {
  clientId: string;
  code: string;
  redirectUri: string;
}
