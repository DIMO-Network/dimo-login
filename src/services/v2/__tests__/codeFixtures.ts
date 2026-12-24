/**
 * Test fixtures for accounts v2's code and session calls: verification and
 * session tokens, real P-256 keys, and sign-in steps that seal and sign as the
 * wallet chunk does without Turnkey's enclave.
 */
import { ApiKeyStamper, SignatureFormat } from '@turnkey/api-key-stamper';
import { generateP256KeyPair } from '@turnkey/crypto';

import type { SignInSteps } from '../../walletLoader';

export const b64url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** A verification token as VERIFY_OTP_V2 issues it, bound to `publicKey`. */
export const tokenFor = (publicKey: string, id = 'tok-1') =>
  `${b64url({ alg: 'ES256', typ: 'JWT' })}.${b64url({
    id,
    verification_type: 'OTP_TYPE_EMAIL',
    contact: 'new@x.co',
    organization_id: 'parent-org',
    public_key: publicKey,
    exp: String(Date.now() + 600_000),
  })}.c2ln`;

/** Turnkey's session token for `sub`, ending in 30 minutes. */
export const sessionJwt = (sub = 'sub-1', publicKey = 'pub') =>
  `${b64url({ alg: 'ES256' })}.${b64url({
    exp: Math.floor(Date.now() / 1000) + 1800,
    public_key: publicKey,
    session_type: 'SESSION_TYPE_READ_WRITE',
    user_id: `user-of-${sub}`,
    organization_id: sub,
  })}.c2ln`;

const overKey = ({ privateKey, publicKey }: { privateKey: string; publicKey: string }) =>
  new ApiKeyStamper({ apiPublicKey: publicKey, apiPrivateKey: privateKey });

/**
 * The steps a code sign-in uses: real keys and signatures; the code is
 * "sealed" by naming the key it is for, so the fake accounts can bind its
 * token to that key, as Turnkey does.
 */
export const codeSteps = () =>
  ({
    generateP256KeyPair,
    sealOtpCode: async (_code: string, target: string, publicKey: string) =>
      `sealed-to:${target}:for:${publicKey}`,
    signRaw: (key: { privateKey: string; publicKey: string }, message: string) =>
      overKey(key).sign(message, SignatureFormat.Raw),
    getKeyPairStamper: overKey,
  }) as unknown as SignInSteps;

/** The key a fake-sealed bundle names. */
export const sealedFor = (bundle: string) => bundle.split(':for:')[1] ?? '';

export const ADDRESS = (n: number) => `0x${String(n).padStart(40, '0')}` as const;

/** GET /v2/me's answer, deployed unless `smartAccount` says otherwise. */
export const meAnswer = (overrides: Record<string, unknown> = {}) => ({
  did: null,
  email: 'jun@x.co',
  emailVerified: true,
  subOrganizationId: 'sub-1',
  walletAddress: ADDRESS(1),
  smartAccount: { address: ADDRESS(2), chain: 'POLYGON' as const } as {
    address: string;
    chain: 'POLYGON';
  } | null,
  hasPasskey: false,
  credentialIds: [],
  hasPhone: false,
  phone: null,
  ...overrides,
});

export const json = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
