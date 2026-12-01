/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { OemBrand } from '../../../services/brandService';

vi.mock('@dimo-network/transactions', () => ({ Permission: {} }));
const mockShare = vi.fn();
const mockFinish = vi.fn();
vi.mock('../../../hooks/useShareAccounts', () => ({
  useShareAccounts: () => mockShare,
}));
vi.mock('../../../hooks/useFinishShareAccounts', () => ({
  useFinishShareAccounts: () => mockFinish,
}));
let mockOemBrand: OemBrand | null = null;
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => ({
    clientId: '0x2222222222222222222222222222222222222222',
    devLicenseAlias: 'Hanami Rentals',
    redirectUri: 'https://hanami.example/cb',
    utm: '',
    expirationDate: BigInt(Date.parse('2027-10-27T12:00:00Z') / 1000),
    oemBrand: mockOemBrand,
  }),
}));
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({
    user: {
      email: 'jun@example.com',
      smartContractAddress: '0xabc0000000000000000000000000000000000001',
    },
    jwt: 'user-jwt',
  }),
}));
// The oracle's answers; its URL still comes from the environment.
vi.mock('../../../services/canopyOracleService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/canopyOracleService')>()),
  claimInsurancePull: vi.fn(),
  getInsurancePull: vi.fn(),
}));
// Canopy's widget, reduced to what it reports back.
const mockView = vi.fn();
vi.mock('../InsuranceImportView', () => ({
  InsuranceImportView: (props: {
    publicAlias: string;
    onConnected: (pullId: string) => void;
    onClose: (errorMessage?: { key: string }) => void;
  }) => {
    mockView(props);
    return (
      <div>
        <p>Canopy link: {props.publicAlias}</p>
        <button onClick={() => props.onConnected('pull-1')}>
          Insurer login succeeds
        </button>
        <button onClick={() => props.onClose()}>Done</button>
        <button onClick={() => props.onClose({ key: 'insurance.error.provider' })}>
          Exit with an error
        </button>
      </div>
    );
  },
}));
const mockUi = { setUiState: vi.fn(), setBusy: vi.fn() };
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));
const mockSendError = vi.fn();
vi.mock('../../../utils/errorUtils', () => ({
  sendErrorToParent: (...args: unknown[]) => mockSendError(...args),
}));
vi.mock('../../../utils/authUtils', () => ({ isInvalidSessionError: () => false }));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));

import {
  claimInsurancePull,
  getInsurancePull,
} from '../../../services/canopyOracleService';
import { MAX_POLL_MS, POLL_INTERVAL_MS } from '../../../hooks/useInsuranceImport';
import { AccountManager } from '../AccountManager';

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mockOemBrand = null;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it('names the documents and how long, then signs on Allow', async () => {
  mockShare.mockResolvedValue(undefined);
  render(<AccountManager />);

  expect(
    screen.getByRole('heading', {
      name: 'Hanami Rentals wants access to your documents',
    }),
  ).toBeInTheDocument();
  expect(screen.getByText('Driver documents')).toBeInTheDocument();
  expect(screen.getByText('Original driver document files')).toBeInTheDocument();
  expect(screen.getByText(/Until Oct 27, 2027/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Allow access' }));
  await waitFor(() => expect(mockFinish).toHaveBeenCalled());
  expect(mockSendError).not.toHaveBeenCalled();
});

it('reports Cancel as a rejection, never as success', () => {
  render(<AccountManager />);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(mockSendError).toHaveBeenCalledWith(
    'User cancelled document sharing',
    'https://hanami.example/cb',
    '',
    mockUi.setUiState,
  );
  expect(mockShare).not.toHaveBeenCalled();
});

it('says nothing was shared and shows the reason when signing fails', async () => {
  mockShare.mockRejectedValue(new Error('bundler rejected the operation'));
  render(<AccountManager />);
  fireEvent.click(screen.getByRole('button', { name: 'Allow access' }));

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Couldn’t share your documents');
  expect(alert).toHaveTextContent('Details: bundler rejected the operation');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  expect(mockFinish).not.toHaveBeenCalled();
});

describe('importing insurance from the insurer', () => {
  const toyota: OemBrand = {
    name: 'Toyota',
    logoUrl: null,
    iconUrl: null,
    primaryColor: null,
    canopyAlias: 'dimo-toyota',
  };
  const pending = { pullId: 'pull-1', status: 'pending' as const, documents: 0 };
  const importButton = () =>
    screen.queryByRole('button', { name: 'Import from your insurer' });
  const allowButton = () => screen.getByRole('button', { name: 'Allow access' });

  beforeEach(() => {
    vi.stubEnv('REACT_APP_CANOPY_ORACLE_URL', 'https://canopy-oracle.example');
    vi.stubEnv('REACT_APP_ENVIRONMENT', 'dev');
    vi.mocked(claimInsurancePull).mockResolvedValue(pending);
    vi.mocked(getInsurancePull).mockResolvedValue(pending);
    mockOemBrand = toyota;
  });

  const openAndConnect = () => {
    fireEvent.click(importButton()!);
    fireEvent.click(screen.getByRole('button', { name: 'Insurer login succeeds' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  };

  it('is hidden when the deployment has no oracle', () => {
    vi.stubEnv('REACT_APP_CANOPY_ORACLE_URL', '');
    render(<AccountManager />);
    expect(screen.queryByText('Add your insurance card')).not.toBeInTheDocument();
    expect(importButton()).not.toBeInTheDocument();
  });

  it('is hidden when no Canopy link resolves for the OEM', () => {
    vi.stubEnv('REACT_APP_ENVIRONMENT', 'prod');
    vi.stubEnv('REACT_APP_CANOPY_PUBLIC_ALIAS', '');
    vi.stubEnv('REACT_APP_CANOPY_BRAND_ALIASES', '');
    mockOemBrand = { ...toyota, canopyAlias: undefined };
    render(<AccountManager />);
    expect(importButton()).not.toBeInTheDocument();
  });

  it("opens the OEM's Canopy link in the screen, and comes back to the consent", () => {
    render(<AccountManager />);
    expect(screen.getByText('Add your insurance card')).toBeInTheDocument();

    fireEvent.click(importButton()!);
    expect(screen.getByText('Canopy link: dimo-toyota')).toBeInTheDocument();
    expect(mockView).toHaveBeenLastCalledWith(
      expect.objectContaining({
        clientId: '0x2222222222222222222222222222222222222222',
        brandName: 'Toyota',
      }),
    );
    // The consent's own actions wait until the user is back.
    expect(
      screen.queryByRole('button', { name: 'Allow access' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(
      screen.getByRole('heading', { name: 'Toyota wants access to your documents' }),
    ).toBeInTheDocument();
    expect(claimInsurancePull).not.toHaveBeenCalled();
  });

  it('holds Allow while the documents import, until the import is slow', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<AccountManager />);
    openAndConnect();

    await waitFor(() =>
      expect(claimInsurancePull).toHaveBeenCalledWith(
        'https://canopy-oracle.example',
        'user-jwt',
        'pull-1',
      ),
    );
    expect(screen.getByText('Importing your insurance documents…')).toBeInTheDocument();
    expect(allowButton()).toHaveAttribute('aria-disabled', 'true');
    expect(allowButton()).toHaveAccessibleDescription(
      'You can allow access once your insurance documents finish importing.',
    );
    fireEvent.click(allowButton());
    expect(mockShare).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(MAX_POLL_MS + POLL_INTERVAL_MS);
    });
    expect(
      screen.getByText(/taking longer than usual. You can continue/),
    ).toBeInTheDocument();
    expect(allowButton()).not.toHaveAttribute('aria-disabled');

    mockShare.mockResolvedValue(undefined);
    fireEvent.click(allowButton());
    await waitFor(() => expect(mockFinish).toHaveBeenCalled());
  });

  it('frees Allow once the documents are in the glovebox', async () => {
    vi.mocked(claimInsurancePull).mockResolvedValue({
      ...pending,
      status: 'imported',
      documents: 2,
    });
    render(<AccountManager />);
    openAndConnect();

    expect(
      await screen.findByText(
        '2 documents are now in your DIMO glovebox, ready to share.',
      ),
    ).toBeInTheDocument();
    expect(allowButton()).not.toHaveAttribute('aria-disabled');
  });

  it("shows why Canopy closed when the insurer login didn't go through", () => {
    render(<AccountManager />);
    fireEvent.click(importButton()!);
    fireEvent.click(screen.getByRole('button', { name: 'Exit with an error' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your insurer isn’t responding right now. Please try again later.',
    );
    expect(allowButton()).not.toHaveAttribute('aria-disabled');

    // A new attempt starts clean.
    fireEvent.click(importButton()!);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("doesn't let a Canopy exit error hide an import that has started", async () => {
    render(<AccountManager />);
    fireEvent.click(importButton()!);
    fireEvent.click(screen.getByRole('button', { name: 'Insurer login succeeds' }));
    fireEvent.click(screen.getByRole('button', { name: 'Exit with an error' }));

    expect(screen.getByText('Importing your insurance documents…')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await waitFor(() => expect(claimInsurancePull).toHaveBeenCalled());
  });
});
