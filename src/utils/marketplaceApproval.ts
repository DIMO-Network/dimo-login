/**
 * The one advanced transaction the login reads out in words: a repair shop
 * letting the DIMO service marketplace spend its USDC, approve(operator,
 * amount) on Polygon, which the marketplace draws on as the shop unlocks jobs.
 *
 * Anything that isn't exactly that falls back to the generic screen, which
 * shows the raw call. Matching is judged on what would be signed: the call
 * encodeAdvancedCall encodes, the one executeAdvancedTransaction sends, read
 * back as USDC's approve.
 *
 * Settings, read as the literal `process.env.REACT_APP_*` the build inlines,
 * on each call, so tests can set them:
 * - REACT_APP_MARKETPLACE_OPERATORS: the marketplace operator addresses a shop
 *   may approve, comma-separated. Unset or empty (the default), nothing matches.
 * - REACT_APP_MARKETPLACE_TESTNET_USDC: the USDC contract on dev builds
 *   (REACT_APP_ENVIRONMENT dev or development: Polygon Amoy). Unset, nothing
 *   matches there. In prod it is ignored and only Polygon native USDC matches.
 *   On any other build nothing matches: see marketplaceConfig.
 */
import {
  decodeFunctionData,
  encodeFunctionData,
  formatUnits,
  getAddress,
  isAddress,
  type Hex,
} from 'viem';

import { encodeAdvancedCall } from './transactionArgs';

/** Circle's native USDC on Polygon PoS, the token marketplace unlocks move. */
export const POLYGON_USDC: Hex = '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359';
const USDC_DECIMALS = 6;
/**
 * The most an approval may be for and still be read out: 100,000 USDC. A
 * larger one, the unlimited 2^256-1 included, shows the raw call instead.
 */
const MAX_MARKETPLACE_APPROVAL = 100_000n * 10n ** BigInt(USDC_DECIMALS);

const APPROVE_ABI = [
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
] as const;

export type MarketplaceConfig = {
  /** The USDC contract on this build's chain; null matches nothing. */
  usdc: Hex | null;
  /** Marketplace operator addresses, checksummed; empty matches nothing. */
  operators: Hex[];
};

export type MarketplaceApproval = {
  token: Hex;
  spender: Hex;
  /** In USDC base units (6 decimals). */
  amount: bigint;
  /** The amount in USDC as a plain decimal string ("25", "1234.5"), for formatDecimal. */
  display: string;
};

/**
 * An address as the wallet takes it: exact (no surrounding space), and in
 * mixed case only with its checksum. A setting is trimmed first; a checksum
 * that's wrong there is most likely a typo, so it's dropped too.
 */
const toAddress = (value: unknown, { trim = false } = {}): Hex | null => {
  if (typeof value !== 'string') return null;
  const text = trim ? value.trim() : value;
  return isAddress(text) ? getAddress(text) : null;
};

/**
 * This build's USDC. The chain is the one both signers send on: accounts v2
 * sends prod on Polygon and anything else on Amoy (accountsV2), the wallet
 * signer it falls back to sends dev and development on Amoy and anything else
 * on Polygon (the SDK's ENV_MAPPING). They agree on prod and on dev or
 * development only; anywhere else (local, unset, production, ...) the screen
 * could name the wrong chain's token, so nothing matches.
 */
const usdcForBuild = (environment: string | undefined): Hex | null => {
  if (environment === 'prod') return POLYGON_USDC;
  if (environment === 'dev' || environment === 'development') {
    return toAddress(process.env.REACT_APP_MARKETPLACE_TESTNET_USDC, { trim: true });
  }
  return null;
};

export const marketplaceConfig = (): MarketplaceConfig => ({
  usdc: usdcForBuild(process.env.REACT_APP_ENVIRONMENT),
  operators: (process.env.REACT_APP_MARKETPLACE_OPERATORS ?? '')
    .split(',')
    .map((address) => toAddress(address, { trim: true }))
    .filter((address): address is Hex => address !== null),
});

/**
 * The marketplace approval this request is, or null for anything else. All
 * must hold: one call (not a list), to this build's USDC, sending no POL,
 * that encodes to exactly approve(address,uint256), for a configured
 * operator, of more than 0 and at most MAX_MARKETPLACE_APPROVAL.
 */
export const matchMarketplaceApproval = (
  transactionData: unknown,
  config: MarketplaceConfig = marketplaceConfig(),
): MarketplaceApproval | null => {
  if (!config.usdc || !config.operators.length) return null;
  if (
    !transactionData ||
    typeof transactionData !== 'object' ||
    Array.isArray(transactionData)
  ) {
    return null;
  }
  const { address, abi, functionName, args, value } = transactionData as Record<
    string,
    unknown
  >;
  if (toAddress(address) !== config.usdc) return null;
  if (functionName !== 'approve' || !Array.isArray(abi) || !Array.isArray(args)) {
    return null;
  }
  try {
    // The call the wallet would send: no POL may go with it.
    const call = encodeAdvancedCall({
      address: address as Hex,
      abi,
      functionName,
      args,
      value: value as string | bigint | undefined,
    });
    if (call.value !== 0n) return null;
    const { data } = call;
    const {
      args: [spender, amount],
    } = decodeFunctionData({ abi: APPROVE_ABI, data });
    // Byte for byte approve(spender, amount): no other function under its
    // name, no extra or dirty bytes USDC would read differently.
    const canonical = encodeFunctionData({
      abi: APPROVE_ABI,
      functionName: 'approve',
      args: [spender, amount],
    });
    if (data.toLowerCase() !== canonical.toLowerCase()) return null;

    const operator = getAddress(spender);
    if (!config.operators.includes(operator)) return null;
    if (amount <= 0n || amount > MAX_MARKETPLACE_APPROVAL) return null;
    return {
      token: config.usdc,
      spender: operator,
      amount,
      display: formatUnits(amount, USDC_DECIMALS),
    };
  } catch {
    // Not encodable or not an approve: the generic screen shows it as it is.
    return null;
  }
};
