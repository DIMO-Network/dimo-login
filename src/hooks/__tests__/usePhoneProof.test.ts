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

it('holds the latest proof, for every screen, until it is dropped', () => {
  expect(proof().held()).toBeNull();
  proof().hold(PROOF);
  expect(proof().held()).toEqual(PROOF);
  const other = { ...PROOF, phone: '+12125550199' };
  proof().hold(other);
  expect(proof().held()).toEqual(other);
  proof().drop();
  expect(proof().held()).toBeNull();
});

it('keeps it in memory only', () => {
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  const address = window.location.href;
  proof().hold(PROOF);
  expect(setItem).not.toHaveBeenCalled();
  expect(window.location.href).toBe(address);
  expect(document.cookie).not.toContain('2125550123');
});
