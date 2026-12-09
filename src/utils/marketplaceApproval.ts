/**
 * The one advanced transaction the login reads out in words: a repair shop
 * letting the DIMO service marketplace spend its USDC, approve(operator,
 * amount) on Polygon, so each unlock can later move exactly 1 USDC.
 *
 * Anything that isn't exactly that falls back to the generic screen, which
 * shows the raw call. Matching is judged on what would be signed: the call is
 * encoded as executeAdvancedTransaction encodes it, then read back as
 * USDC's approve.
 *
 * Settings, read as the literal `process.env.REACT_APP_*` the build inlines,
 * on each call, so tests can set them:
 * - REACT_APP_MARKETPLACE_OPERATORS: the marketplace operator addresses a shop
 *   may approve, comma-separated. Unset or empty (the default), nothing matches.
 * - REACT_APP_MARKETPLACE_TESTNET_USDC: the USDC contract outside prod (Polygon
 *   Amoy). Unset, nothing matches there. In prod it is ignored and only Polygon
 *   native USDC matches.
 */
import {
  decodeFunctionData,
  encodeFunctionData,
  formatUnits,
  getAddress,
  isAddress,
  type Hex,
} from 'viem';

import { parseTransactionArgs, parseTransactionValue } from './transactionArgs';

/** Circle's native USDC on Polygon PoS, the token marketplace unlocks move. */
export const POLYGON_USDC: Hex = '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359';
export const USDC_DECIMALS = 6;
/**
 * The most an approval may be for and still be read out: 100,000 USDC. A
 * larger one, the unlimited 2^256-1 included, shows the raw call instead.
 */
export const MAX_MARKETPLACE_APPROVAL = 100_000n * 10n ** BigInt(USDC_DECIMALS);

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
  /** The amount in USDC as a plain decimal string ("25", "1234.5"), for formatNumber. */
  display: string;
};

const toAddress = (value: unknown): Hex | null => {
  const text = typeof value === 'string' ? value.trim() : '';
  return isAddress(text, { strict: false }) ? getAddress(text) : null;
};

export const marketplaceConfig = (): MarketplaceConfig => {
  // The chain follows the build: Polygon in prod, Amoy anywhere else (accountsV2).
  const prod = process.env.REACT_APP_ENVIRONMENT === 'prod';
  const operators = (process.env.REACT_APP_MARKETPLACE_OPERATORS ?? '')
    .split(',')
    .map(toAddress)
    .filter((address): address is Hex => address !== null);
  return {
    usdc: prod ? POLYGON_USDC : toAddress(process.env.REACT_APP_MARKETPLACE_TESTNET_USDC),
    operators,
  };
};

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
    if (parseTransactionValue(value as string | bigint | undefined) !== 0n) return null;
    // The calldata the wallet would send, encoded as executeAdvancedTransaction does.
    const data = encodeFunctionData({
      abi,
      functionName,
      args: parseTransactionArgs(args),
    });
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
