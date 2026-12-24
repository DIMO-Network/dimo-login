import type { SdkConfig } from '@dimo-network/transactions/accounts';

import { fetchWithTimeout } from '../../utils/withTimeout';
import { DIMO_ACCOUNTS_BASE_URL } from '../accountsBaseUrl';

/**
 * The SDK's settings for the accounts v2 calls that need no DID, read on each
 * call: accounts' origin (the v1 setting ends in /api; the SDK adds /api/v2),
 * DIMO's Turnkey parent organization, and each request bounded by `timeoutMs`.
 * dauth, the directory and the chain aren't used there.
 */
export const sdkConfig = (timeoutMs: number, extra: RequestInit = {}): SdkConfig => ({
  accountsUrl: new URL(DIMO_ACCOUNTS_BASE_URL).origin,
  dauthUrl: '',
  directoryUrl: '',
  rpcUrls: {},
  turnkeyParentOrgId: process.env.REACT_APP_TURNKEY_PARENT_ORG_ID ?? '',
  fetchImpl: (input, init) => fetchWithTimeout(input, { ...init, ...extra }, timeoutMs),
});
