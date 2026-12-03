/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * A v2 code session (OTP_LOGIN_V2) is this page's own P-256 key pair, an API
 * key on the person's Turnkey user. The real Turnkey crypto and API-key
 * stamper run here; only the wallet signer is a stand-in.
 */
vi.mock('@dimo-network/transactions', () => ({
  KernelSigner: class {},
  newKernelConfig: (config: unknown) => config,
}));
vi.mock('@dimo-network/transactions/dist/core/types/args', () => ({}));

import { ApiKeyStamper } from '@turnkey/api-key-stamper';
import { generateP256KeyPair, uncompressRawPublicKey } from '@turnkey/crypto';
import { uint8ArrayFromHexString } from '@turnkey/encoding';

import { getSessionKeyStamper, sealOtpCode, signRaw } from '../turnkeyService';

/** Bytes WebCrypto takes (an ArrayBuffer-backed copy). */
const bytes = (value: Uint8Array) => new Uint8Array(value);

const verifies = async (publicKey: string, message: string, signature: string) => {
  const key = await crypto.subtle.importKey(
    'raw',
    bytes(uncompressRawPublicKey(uint8ArrayFromHexString(publicKey))),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    bytes(uint8ArrayFromHexString(signature)),
    new TextEncoder().encode(message),
  );
};

describe('a v2 code session’s key', () => {
  it('stamps as the stored key pair itself', () => {
    const stamper = getSessionKeyStamper({
      sessionType: 'otp_session',
      privateKey: 'aa'.repeat(32),
      publicKey: `02${'bb'.repeat(32)}`,
      session: 'session-jwt',
    });
    expect(stamper).toBeInstanceOf(ApiKeyStamper);
    expect(stamper.apiPrivateKey).toBe('aa'.repeat(32));
    expect(stamper.apiPublicKey).toBe(`02${'bb'.repeat(32)}`);
  });

  it('signs a message raw (r‖s, hex), over SHA-256, as Turnkey’s API-key client signatures want', async () => {
    const { privateKey, publicKey } = generateP256KeyPair();
    const message =
      '{"login":{"publicKey":"02ab"},"tokenId":"t-1","type":"USAGE_TYPE_LOGIN"}';

    const signature = await signRaw({ privateKey, publicKey }, message);

    expect(signature).toMatch(/^[0-9a-f]{128}$/);
    await expect(verifies(publicKey, message, signature)).resolves.toBe(true);
    await expect(verifies(publicKey, `${message} `, signature)).resolves.toBe(false);
  });
});

describe('sealOtpCode', () => {
  it('refuses a target that Turnkey’s enclave didn’t sign', async () => {
    const forged = JSON.stringify({
      enclaveQuorumPublic: `04${'11'.repeat(64)}`,
      dataSignature: '22'.repeat(64),
      data: Buffer.from(
        JSON.stringify({ targetPublic: `04${'33'.repeat(64)}` }),
      ).toString('hex'),
    });
    await expect(
      sealOtpCode('123456', forged, generateP256KeyPair().publicKey),
    ).rejects.toThrow();
  });
});
