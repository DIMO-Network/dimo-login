/**
 * The oracle says what to sign to connect a car. The wallet signs it silently
 * in the open session, so it's checked first: only the two mints this step is
 * for, on DIMO's registry, for this person.
 */
const REGISTRY =
  process.env.REACT_APP_ENVIRONMENT === 'prod'
    ? { address: '0xFA8beC73cebB9D88FF88a2f75E7D7312f2Fd39EC', chainId: 137 }
    : { address: '0x5eAA326fB2fc97fAcCe6A79A304876daD0F2e96c', chainId: 80002 };

const DOMAIN_FIELDS = [
  'string name',
  'string version',
  'uint256 chainId',
  'address verifyingContract',
];
const NEW_CAR = 'MintVehicleWithDeviceDefinitionSign';
const RECONNECT = 'MintSyntheticDeviceSign';
const FIELDS: Record<string, string[]> = {
  [NEW_CAR]: [
    'uint256 manufacturerNode',
    'address owner',
    'string deviceDefinitionId',
    'string[] attributes',
    'string[] infos',
  ],
  [RECONNECT]: ['uint256 connectionId', 'uint256 vehicleNode'],
};

type Field = { name: string; type: string };

export interface MintPayload {
  types: Record<string, Field[]>;
  primaryType: string;
  domain: Record<string, unknown>;
  message: Record<string, unknown>;
}

export class UnexpectedMintPayloadError extends Error {
  constructor(what: string) {
    super(`tesla-oracle asked to sign something else: ${what}`);
    this.name = 'UnexpectedMintPayloadError';
  }
}

const sameAddress = (a: unknown, b: string) =>
  typeof a === 'string' && a.toLowerCase() === b.toLowerCase();

const sameNumber = (a: unknown, b: number) => {
  try {
    return (typeof a === 'string' || typeof a === 'number') && BigInt(a) === BigInt(b);
  } catch {
    return false;
  }
};

const sameFields = (fields: unknown, expected: string[]) =>
  Array.isArray(fields) &&
  fields.length === expected.length &&
  (fields as (Field | null)[]).every(
    (field, i) => `${field?.type} ${field?.name}` === expected[i],
  );

/**
 * Throws unless the payload mints a car to `owner` or, with `vehicleTokenId`,
 * reconnects that car.
 */
export function assertMintPayload(
  payload: unknown,
  { owner, vehicleTokenId }: { owner: string; vehicleTokenId?: number },
): asserts payload is MintPayload {
  const { types, primaryType, domain, message } = (payload ?? {}) as Partial<MintPayload>;
  const check = (ok: boolean, what: string) => {
    if (!ok) throw new UnexpectedMintPayloadError(what);
  };
  check(primaryType === (vehicleTokenId ? RECONNECT : NEW_CAR), 'action');
  check(
    Object.keys(types ?? {}).length === 2 &&
      sameFields(types?.EIP712Domain, DOMAIN_FIELDS) &&
      sameFields(types?.[primaryType!], FIELDS[primaryType!]),
    'fields',
  );
  check(domain?.name === 'DIMO' && domain.version === '1', 'domain');
  check(sameAddress(domain?.verifyingContract, REGISTRY.address), 'contract');
  check(sameNumber(domain?.chainId, REGISTRY.chainId), 'chain');
  if (vehicleTokenId) {
    check(sameNumber(message?.vehicleNode, vehicleTokenId), 'vehicle');
  } else {
    check(sameAddress(message?.owner, owner), 'owner');
  }
}
