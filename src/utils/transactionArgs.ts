/**
 * How an app's advanced transaction is read before it is encoded and sent
 * (executeAdvancedTransaction). Anything that judges a request by what will
 * be signed reads it the same way, through these.
 */
import { encodeFunctionData, type Hex } from 'viem';

/**
 * Args that read as an integer become bigints (uint256 amounts arrive as
 * strings in JSON); anything else is kept. "Read as" is String(v), so a
 * number, a bigint or a one-element array of one converts too.
 */
export function parseTransactionArgs(rawValues: any[]): any[] {
  return rawValues.map((v) => {
    if (/^-?\d+$/.test(v)) {
      return BigInt(v);
    }
    return v;
  });
}

/** The native value sent with the call: none (or empty) is 0. */
export function parseTransactionValue(
  rawValue?: bigint | string | number | null,
): bigint {
  if (!rawValue) return BigInt(0);
  return BigInt(rawValue);
}

/** An app's advanced transaction as the app sends it. */
export type AdvancedTransactionRequest = {
  address: Hex;
  abi: any;
  functionName: string;
  args: any[];
  value?: bigint | string | number | null;
};

/**
 * The call the wallet sends for an advanced transaction: args and value read
 * as above, then encoded. executeAdvancedTransaction sends this through
 * accounts v2, and the readable approval screen judges a request by it, so
 * what the screen reads out is what is signed.
 */
export function encodeAdvancedCall({
  address,
  abi,
  functionName,
  args,
  value,
}: AdvancedTransactionRequest): { to: Hex; value: bigint; data: Hex } {
  return {
    to: address,
    value: parseTransactionValue(value),
    data: encodeFunctionData({ abi, functionName, args: parseTransactionArgs(args) }),
  };
}
