import React from 'react';
import { render, screen } from '@testing-library/react';

const mockCreds: Record<string, unknown> = {};
vi.mock('../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => mockCreds,
}));

// eslint-disable-next-line import/first -- vi.mock must precede the import it mocks
import { useAppName } from '../useAppName';

const Name = () => <p>{useAppName()}</p>;
const nameFor = (creds: Record<string, unknown>) => {
  Object.keys(mockCreds).forEach((key) => delete mockCreds[key]);
  Object.assign(mockCreds, { oemBrand: null, devLicenseAlias: '', ...creds });
  render(<Name />);
  return screen.getByRole('paragraph').textContent;
};

it("is an app DID's published name (DevCredentialsContext keeps it as the alias)", () => {
  expect(
    nameFor({
      clientId: 'did:dimo:appappappappappappappapp',
      devLicenseAlias: 'Fleet Example',
    }),
  ).toBe('Fleet Example');
});

describe('for a v1 client ID, as before', () => {
  const V1 = '0x2222222222222222222222222222222222222222';

  it('is its brand first', () => {
    expect(
      nameFor({
        clientId: V1,
        devLicenseAlias: 'Acme',
        oemBrand: { name: 'Acme Motors' },
      }),
    ).toBe('Acme Motors');
  });

  it('then its license alias', () => {
    expect(nameFor({ clientId: V1, devLicenseAlias: 'Acme' })).toBe('Acme');
  });

  it('then the fallback', () => {
    expect(nameFor({ clientId: V1 })).toBe('the application developer');
  });
});
