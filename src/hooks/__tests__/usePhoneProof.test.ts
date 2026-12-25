import { renderHook } from '@testing-library/react';
import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';

import { usePhoneProof } from '../usePhoneProof';

const PROOF: PhoneCodeProof = {
  phone: '+12125550123',
  codeId: 'code-1',
  verificationToken: 'verification-token',
  sessionKey: { privateKey: 'private-key', publicKey: 'public-key' },
  clientSignature: {
    publicKey: 'public-key',
    scheme: 'CLIENT_SIGNATURE_SCHEME_API_P256',
    message: 'message',
    signature: 'signature',
  },
};

const proof = () => renderHook(() => usePhoneProof()).result.current;

afterEach(() => proof().drop());

it('holds the proof of the flow under way, for every screen, until it is dropped', () => {
  expect(proof().held()).toBeNull();
  const flow = proof().start();
  expect(proof().isCurrent(flow)).toBe(true);
  expect(proof().hold(flow, PROOF)).toBe(true);
  expect(proof().held()).toEqual(PROOF);
  expect(proof().isCurrent(flow)).toBe(true);
  proof().drop();
  expect(proof().held()).toBeNull();
  expect(proof().isCurrent(flow)).toBe(false);
});

it('never holds one that comes after its flow was dropped', () => {
  const flow = proof().start();
  proof().drop();
  expect(proof().hold(flow, PROOF)).toBe(false);
  expect(proof().held()).toBeNull();
});

it('nor when the same number was asked again, though accounts gives it the same code ID', () => {
  const first = proof().start();
  const second = proof().start();
  expect(proof().hold(first, PROOF)).toBe(false);
  expect(proof().held()).toBeNull();
  expect(proof().hold(second, PROOF)).toBe(true);
});

it('asking for another code forgets the number held', () => {
  proof().hold(proof().start(), PROOF);
  proof().start();
  expect(proof().held()).toBeNull();
});

it('keeps it in memory only', () => {
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  const address = window.location.href;
  proof().hold(proof().start(), PROOF);
  expect(setItem).not.toHaveBeenCalled();
  expect(window.location.href).toBe(address);
  expect(document.cookie).not.toContain('2125550123');
});
