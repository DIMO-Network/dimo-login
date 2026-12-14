/**
 * accountsV2.ts
 *
 * Sends through accounts v2: a dauth session for the
 * signed-in account's wallet, then UserOperations from its kernel through the
 * accounts gas proxy, so no ZeroDev key is needed in the browser. Everything
 * signs with the current Turnkey session stamper. The DPoP key and the dauth
 * session stay in module memory: never in localStorage, sessionStorage or
 * IndexedDB. Part of the wallet chunk, reached only through turnkeyService.
 */
import {
  AccountsError,
  type AccountView,
  claimDid,
  DirectoryUnavailableError,
  type DpopKey,
  generateDpopKey,
  getMe,
  type GasProvider,
  lookupByWallet,
  NetworkError,
  type SdkConfig,
  sendUserOperation,
  type Session,
  signIn,
  SigninError,
  smartAccountAddress,
  TurnkeyWalletSigner,
  turnkeyWalletDidKey,
  waitForUserOperationReceipt,
} from '@dimo-network/transactions/accounts';
import type { ApiKeyStamper } from '@turnkey/api-key-stamper';
import { TurnkeyClient } from '@turnkey/http';
import { createAccount } from '@turnkey/viem';
import type { Hex, LocalAccount } from 'viem';

import {
  getSessionStamper,
  getSessionStamperExpiry,
  SEND_MARGIN_MS,
} from '../sessionStamper';
import { getKernelSigner } from '../turnkeyService';

const POLYGON = 137;
const POLYGON_AMOY = 80002;
// How accounts names both chains (137 in production, 80002 elsewhere).
const ACCOUNT_CHAIN = 'POLYGON';
// Signing in: each request to accounts, dauth, the directory or the RPC, and
// the whole of it, past which the send goes as before (a caller with no v1 to
// fall back to may give both longer: ensureV2Session's requestTimeoutMs and
// signInBudgetMs).
const REQUEST_TIMEOUT_MS = 10_000;
const SIGN_IN_BUDGET_MS = 20_000;

export type V2Unavailable = {
  kind: 'unavailable';
  reason:
    'config_missing' | 'no_session' | 'address_mismatch' | 'claim_refused' | 'v2_down';
};

export type V2Ready = {
  kind: 'ready';
  session: Session;
  walletAccount: LocalAccount;
  chainId: number;
};

/** The signed-in account, as the accounts API records it (UserObject fits). */
export type V2User = {
  subOrganizationId: string;
  walletAddress?: Hex | null;
  smartContractAddress?: Hex | null;
};

export type V2Call = { to: Hex; value?: bigint; data?: Hex };

const chainId = () =>
  process.env.REACT_APP_ENVIRONMENT === 'prod' ? POLYGON : POLYGON_AMOY;

/**
 * The SDK's settings, read from the build's env on each call. Throws when one
 * isn't set, or the accounts URL isn't a URL.
 */
export const v2Config = (): SdkConfig => {
  const accountsUrl = process.env.REACT_APP_DIMO_ACCOUNTS_URL;
  const dauthUrl = process.env.REACT_APP_DAUTH_URL;
  const directoryUrl = process.env.REACT_APP_DID_DIRECTORY_URL;
  const turnkeyParentOrgId = process.env.REACT_APP_TURNKEY_PARENT_ORG_ID;
  const rpcUrl = process.env.REACT_APP_POLYGON_RPC_URL;
  if (!accountsUrl || !dauthUrl || !directoryUrl || !turnkeyParentOrgId || !rpcUrl) {
    throw new Error('Accounts v2 is not configured');
  }
  return {
    // The v1 setting ends in /api; the SDK adds /api/v2 to the origin itself.
    accountsUrl: new URL(accountsUrl).origin,
    dauthUrl,
    directoryUrl,
    turnkeyParentOrgId,
    rpcUrls: { [chainId()]: rpcUrl },
  };
};

const unavailable = (reason: V2Unavailable['reason']): V2Unavailable => ({
  kind: 'unavailable',
  reason,
});

const sameAddress = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Whether the accounts gas proxy takes `kernel` (the wallet's plain kernel) as
 * the account's sender, by the rule of accounts' GasProxyService.assertOwnKernel
 * (src/services/v2/gas-proxy.service.ts): no account is refused; a smart account
 * recorded on this chain is the sender (accounts treats a null chain as Polygon,
 * and its account view already reports it as POLYGON); otherwise the plain
 * kernel of the recorded wallet is, which is `kernel` only for that wallet.
 */
const proxyTakesSender = (
  account: AccountView | null,
  walletAddress: Hex,
  kernel: Hex,
): boolean => {
  if (!account) return false;
  if (account.smartAccount && account.smartAccount.chain === ACCOUNT_CHAIN) {
    return sameAddress(account.smartAccount.address, kernel);
  }
  return !!account.walletAddress && sameAddress(account.walletAddress, walletAddress);
};

/** A service that couldn't be reached or answered 5xx: no answer either way. */
const noAnswer = (error: unknown) =>
  error instanceof NetworkError ||
  error instanceof DirectoryUnavailableError ||
  ((error instanceof SigninError || error instanceof AccountsError) &&
    error.status >= 500);

// The ready session, for one account and the Turnkey session that signed it in.
let cached: { key: string; stamper: ApiKeyStamper; ready: V2Ready } | null = null;

/**
 * Forgets the ready session, so the next ensureV2Session signs in again and
 * measures the device clock's offset from dauth's again: a car delete refused
 * for its time (carDelete.ts) may have used an offset measured before the
 * device clock changed.
 */
export const forgetV2Session = (): void => {
  cached = null;
};

/** Aborts `request` when `signal` does; returns the undo. */
const follow = (signal: AbortSignal | null | undefined, request: AbortController) => {
  if (!signal) return () => {};
  const abort = () => request.abort(signal.reason);
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort);
  return () => signal.removeEventListener('abort', abort);
};

/**
 * cfg whose fetch keeps the signal the SDK passes and, given `timeoutMs`,
 * gives each request that long. Once `stop` aborts it aborts what is in flight
 * and sends nothing more. The SDK reports a rejected fetch as a NetworkError.
 */
const withTimeouts = (
  cfg: SdkConfig,
  stop: AbortSignal,
  timeoutMs?: number,
): SdkConfig => ({
  ...cfg,
  fetchImpl: async (input, init) => {
    stop.throwIfAborted();
    const request = new AbortController();
    const timer =
      timeoutMs === undefined
        ? undefined
        : setTimeout(
            () =>
              request.abort(new DOMException('The request timed out', 'TimeoutError')),
            timeoutMs,
          );
    const undo = [follow(stop, request), follow(init?.signal, request)];
    try {
      return await fetch(input, { ...init, signal: request.signal });
    } finally {
      clearTimeout(timer);
      undo.forEach((unfollow) => unfollow());
    }
  },
});

/**
 * An existing v1 account's first v2 send: its DID, wallet-only (no signing
 * key), linked to the account. A sub-org that still holds the user's phone
 * number refuses the claim (RemovePhoneFirstError), which is claim_refused:
 * that user stays on v1. Removing the phone first (removePhone, then claimDid
 * again) changes the account without telling the user, so it waits for
 * approval (Decision 4).
 */
const claimWalletDid = (cfg: SdkConfig, wallet: TurnkeyWalletSigner, dpopKey: DpopKey) =>
  claimDid(cfg, { wallet, dpopKey });

/** Signs the account's wallet in to dauth (claiming its DID first if need be). Never rejects. */
const openSession = async (
  cfg: SdkConfig,
  stamper: ApiKeyStamper,
  account: {
    subOrganizationId: string;
    walletAddress: Hex;
    /** The kernel the account records; unchecked when a fresh sign-in doesn't know it. */
    smartContractAddress?: Hex | null;
  },
  /** Whether the stamper is still the session to use (the signed-in one's logout ends it). */
  isCurrent: () => boolean = () => getSessionStamper() === stamper,
): Promise<V2Ready | V2Unavailable> => {
  const { subOrganizationId, walletAddress, smartContractAddress } = account;
  let claiming = false;
  try {
    const client = new TurnkeyClient(
      { baseUrl: getKernelSigner().config.turnkeyApiBaseUrl },
      stamper,
    );
    const walletAccount = await createAccount({
      client,
      organizationId: subOrganizationId,
      signWith: walletAddress,
    });
    const chain = chainId();
    const kernel = await smartAccountAddress(cfg, {
      walletViemAccount: walletAccount,
      chainId: chain,
    });
    if (smartContractAddress && !sameAddress(kernel, smartContractAddress))
      return unavailable('address_mismatch');

    const wallet = new TurnkeyWalletSigner({
      client,
      organizationId: subOrganizationId,
      walletAddress,
      didKey: await turnkeyWalletDidKey(client, subOrganizationId, walletAddress),
    });
    const dpopKey = await generateDpopKey();
    const did = await lookupByWallet(cfg, { address: walletAddress });
    let session: Session;
    let claimed: AccountView | undefined;
    if (did) {
      session = await signIn(cfg, {
        did,
        signer: wallet,
        fragment: 'wallet',
        scope: ['read', 'write'],
        dpopKey,
      });
    } else {
      claiming = true;
      ({ session, account: claimed } = await claimWalletDid(cfg, wallet, dpopKey));
      claiming = false;
    }

    if (!session.scopes.includes('write')) {
      console.warn('Accounts v2 unavailable (v2_down): no write scope', session.scopes);
      return unavailable('v2_down');
    }
    // The proxy refuses (403) a sender the account doesn't record: v1 sends instead.
    const account = claimed ?? (await getMe(cfg, { session }));
    if (!proxyTakesSender(account, walletAddress, kernel)) {
      return unavailable('address_mismatch');
    }
    // Logged out (or signed in again) meanwhile: the session isn't this user's to use.
    if (!isCurrent()) return unavailable('no_session');
    return { kind: 'ready', session, walletAccount, chainId: chain };
  } catch (error) {
    const reason = claiming && !noAnswer(error) ? 'claim_refused' : 'v2_down';
    console.warn(`Accounts v2 unavailable (${reason})`, error);
    return unavailable(reason);
  }
};

/**
 * A dauth session for the account's wallet, ready to send from its kernel, or
 * why v2 can't send for it (the caller then sends as before). Never throws.
 * v2 sends only from the wallet's plain kernel, so an account whose smart
 * account is another (a co-signer kernel) is address_mismatch. A wallet
 * without a DID claims one first. Signing in gets SIGN_IN_BUDGET_MS (20 s), or
 * `signInBudgetMs` when the caller gives one, then is v2_down; each of its
 * requests gets REQUEST_TIMEOUT_MS (10 s), or `requestTimeoutMs`. A session is
 * used only while it and the Turnkey session have SEND_MARGIN_MS left, and
 * reused for the same account and Turnkey session only.
 */
export const ensureV2Session = async (
  user: V2User,
  {
    signInBudgetMs = SIGN_IN_BUDGET_MS,
    requestTimeoutMs = REQUEST_TIMEOUT_MS,
  }: { signInBudgetMs?: number; requestTimeoutMs?: number } = {},
): Promise<V2Ready | V2Unavailable> => {
  let cfg: SdkConfig;
  try {
    cfg = v2Config();
  } catch {
    return unavailable('config_missing');
  }
  const stamper = getSessionStamper();
  if (!stamper || (getSessionStamperExpiry() ?? 0) - Date.now() < SEND_MARGIN_MS) {
    cached = null;
    return unavailable('no_session');
  }
  const { subOrganizationId, walletAddress, smartContractAddress } = user;
  if (!walletAddress || !smartContractAddress) return unavailable('address_mismatch');

  const key = `${subOrganizationId} ${walletAddress.toLowerCase()} ${smartContractAddress.toLowerCase()}`;
  if (
    cached?.key === key &&
    cached.stamper === stamper &&
    cached.ready.session.expiresAt.getTime() - SEND_MARGIN_MS > Date.now()
  ) {
    return cached.ready;
  }
  cached = null;

  const stop = new AbortController();
  let budget: ReturnType<typeof setTimeout> | undefined;
  const outOfTime = new Promise<V2Unavailable>((resolve) => {
    budget = setTimeout(() => {
      stop.abort(
        new DOMException('Signing in to accounts v2 took too long', 'TimeoutError'),
      );
      console.warn('Accounts v2 unavailable (v2_down): signing in took too long');
      resolve(unavailable('v2_down'));
    }, signInBudgetMs);
  });
  const opened = openSession(withTimeouts(cfg, stop.signal, requestTimeoutMs), stamper, {
    subOrganizationId,
    walletAddress,
    smartContractAddress,
  }).then((result) => {
    // A sign-in that finished after the budget is dropped.
    if (result.kind === 'ready' && !stop.signal.aborted)
      cached = { key, stamper, ready: result };
    return result;
  });
  try {
    return await Promise.race([opened, outOfTime]);
  } finally {
    clearTimeout(budget);
  }
};

/**
 * A dauth session for a second account the person signed in to inside a flow
 * (otherAccount.ts), with that sign-in's own stamper. Nothing is cached or
 * stored: the module's ready session and the signed-in session stamper are
 * left as they are. Signing in gets `signInBudgetMs`, then is v2_down; each
 * request gets `requestTimeoutMs`. Never throws.
 */
export const openV2SessionFor = async (
  stamper: ApiKeyStamper,
  account: { subOrganizationId: string; walletAddress: Hex },
  {
    signInBudgetMs = SIGN_IN_BUDGET_MS,
    requestTimeoutMs = REQUEST_TIMEOUT_MS,
  }: { signInBudgetMs?: number; requestTimeoutMs?: number } = {},
): Promise<V2Ready | V2Unavailable> => {
  let cfg: SdkConfig;
  try {
    cfg = v2Config();
  } catch {
    return unavailable('config_missing');
  }
  const stop = new AbortController();
  let budget: ReturnType<typeof setTimeout> | undefined;
  const outOfTime = new Promise<V2Unavailable>((resolve) => {
    budget = setTimeout(() => {
      stop.abort(
        new DOMException('Signing in to accounts v2 took too long', 'TimeoutError'),
      );
      resolve(unavailable('v2_down'));
    }, signInBudgetMs);
  });
  const opened = openSession(
    withTimeouts(cfg, stop.signal, requestTimeoutMs),
    stamper,
    account,
    () => !stop.signal.aborted,
  );
  try {
    return await Promise.race([opened, outOfTime]);
  } finally {
    clearTimeout(budget);
  }
};

/**
 * Sends the calls as one UserOperation from the account's kernel and waits for
 * it to land. Returns the transaction hash. `onSent` gets the operation's hash
 * and provider once the bundler has it, before the receipt wait. Throws what
 * the SDK throws: after a UserOperationUnknownError or UserOperationPendingError
 * the operation may still land, so it must not be sent again.
 */
export const sendCallsV2 = async (
  ready: V2Ready,
  calls: V2Call[],
  onSent?: (sent: { userOpHash: Hex; provider: GasProvider }) => void,
  // Once it aborts, the SDK sends nothing more and drops what is in flight.
  stop?: AbortSignal,
): Promise<Hex> => {
  const cfg = stop ? withTimeouts(v2Config(), stop) : v2Config();
  const { session, walletAccount, chainId: chain } = ready;
  const { userOpHash, provider } = await sendUserOperation(cfg, {
    session,
    walletViemAccount: walletAccount,
    chainId: chain,
    calls,
  });
  onSent?.({ userOpHash, provider });
  const { transactionHash } = await waitForUserOperationReceipt(cfg, {
    session,
    chainId: chain,
    provider,
    userOpHash,
  });
  return transactionHash;
};
