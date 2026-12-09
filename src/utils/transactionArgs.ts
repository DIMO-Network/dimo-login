/**
 * How an app's advanced transaction is read before it is encoded and sent
 * (executeAdvancedTransaction). Anything that judges a request by what will
 * be signed reads it the same way, through these.
 */

/** Integer strings become bigints (uint256 amounts arrive as strings in JSON); anything else is kept. */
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
