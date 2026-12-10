/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const REDIRECT_URI = 'https://shop.example/callback';
const UTM = 'utm_source=shop';
const OPERATOR = '0xA11ce0000000000000000000000000000000ba5E';
const USDC = '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359';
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
];
// The shop app's request, as the SDK posts it (value '' when none is given).
const approval = (amount = '25000000') => ({
  address: USDC,
  abi: APPROVE_ABI,
  functionName: 'approve',
  args: [OPERATOR, amount],
  value: '',
});

let mockTransactionData: unknown = approval();
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => ({
    redirectUri: REDIRECT_URI,
    utm: UTM,
    transactionData: mockTransactionData,
    devLicenseAlias: 'Corner Garage',
    oemBrand: null,
  }),
}));
const mockValidateSession = vi.fn();
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({ jwt: 'jwt', validateSession: mockValidateSession }),
}));
const mockSetUiState = vi.fn();
const mockSetComponentData = vi.fn();
const mockSetBusy = vi.fn();
vi.mock('../../../context/UIManagerContext', () => ({
  useUIManager: () => ({
    setUiState: mockSetUiState,
    setComponentData: mockSetComponentData,
    setBusy: mockSetBusy,
  }),
}));
const mockExecute = vi.fn();
vi.mock('../../../services/turnkeyService', () => ({
  executeAdvancedTransaction: (...args: unknown[]) => mockExecute(...args),
}));
const mockSendTxn = vi.fn();
vi.mock('../../../utils/txnUtils', () => ({
  sendTxnResponseToParent: (...args: unknown[]) => mockSendTxn(...args),
}));
const mockSendError = vi.fn();
vi.mock('../../../utils/errorUtils', () => ({
  sendErrorToParent: (...args: unknown[]) => mockSendError(...args),
}));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));

import { AdvancedTransaction } from '../AdvancedTransaction';
import { UiStates } from '../../../enums';

const saved = { ...process.env };
beforeEach(() => {
  process.env.REACT_APP_ENVIRONMENT = 'prod';
  process.env.REACT_APP_MARKETPLACE_OPERATORS = OPERATOR;
  mockTransactionData = approval();
  mockValidateSession.mockResolvedValue(true);
  mockExecute.mockResolvedValue('0xhash');
});
afterEach(() => {
  process.env = { ...saved };
});

/** The same request, read out (operator configured) or shown raw (not configured). */
const SCREENS = [
  { screen: 'readable', operators: OPERATOR, reject: 'Not now' },
  { screen: 'generic', operators: '', reject: 'Reject' },
];

describe('the marketplace’s USDC approval', () => {
  it('is read out in words, with the amount in USDC', () => {
    render(<AdvancedTransaction />);

    expect(
      screen.getByRole('heading', { name: 'Allow DIMO Marketplace to use your USDC' }),
    ).toBeInTheDocument();
    expect(screen.getByText('25 USDC')).toBeInTheDocument();
    expect(
      screen.getByText(
        'DIMO Marketplace will be able to move up to 25 USDC from your account. It uses this to pay for the jobs you unlock.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not now' })).toBeInTheDocument();
    // None of the generic screen's raw call.
    expect(screen.queryByText(/non-standard transaction/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(screen.queryByText('Parameters')).toBeNull();
  });

  it('still says who is asking: the app and where the request comes from', () => {
    render(<AdvancedTransaction />);

    // The registered redirect URI's host, as the generic screen shows it.
    expect(screen.getByText('shop.example')).toBeInTheDocument();
    expect(screen.getByText('Requested by')).toBeInTheDocument();
    expect(screen.getByText('Corner Garage')).toBeInTheDocument();
    expect(screen.getByText(OPERATOR)).toBeInTheDocument();
    expect(screen.getByText(USDC)).toBeInTheDocument();
  });

  it('shows the amount with its decimals, grouped', () => {
    mockTransactionData = approval('1234500000');
    render(<AdvancedTransaction />);

    expect(screen.getByText('1,234.5 USDC')).toBeInTheDocument();
    expect(
      screen.getByText(/move up to 1,234\.5 USDC from your account/),
    ).toBeInTheDocument();
  });

  it.each([
    [
      'no operator is configured',
      () => delete process.env.REACT_APP_MARKETPLACE_OPERATORS,
    ],
    [
      'the amount is unlimited',
      () => (mockTransactionData = approval(`${2n ** 256n - 1n}`)),
    ],
    ['it is two calls', () => (mockTransactionData = [approval(), approval()])],
  ])('is shown on the generic screen when %s', (_, arrange) => {
    arrange();
    render(<AdvancedTransaction />);

    expect(
      screen.getByRole('heading', { name: 'Approve a transaction' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/non-standard transaction/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
    expect(screen.queryByText(/DIMO Marketplace/)).toBeNull();
  });
});

describe.each(SCREENS)('on the $screen screen', ({ operators, reject }) => {
  beforeEach(() => {
    process.env.REACT_APP_MARKETPLACE_OPERATORS = operators;
  });

  it('Approve sends the request as the app made it and hands back the hash', async () => {
    render(<AdvancedTransaction />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(mockSendTxn).toHaveBeenCalledTimes(1));
    expect(mockValidateSession).toHaveBeenCalledTimes(1);
    expect(mockExecute).toHaveBeenCalledWith(
      USDC,
      APPROVE_ABI,
      'approve',
      [OPERATOR, '25000000'],
      '',
    );
    expect(mockSendTxn).toHaveBeenCalledWith(
      '0xhash',
      'jwt',
      REDIRECT_URI,
      expect.any(Function),
    );
    expect(mockSetBusy.mock.calls).toEqual([[true], [false]]);

    const onSuccess = mockSendTxn.mock.calls[0][3] as (hash: string) => void;
    onSuccess('0xhash');
    expect(mockSetComponentData).toHaveBeenCalledWith({ transactionHash: '0xhash' });
    expect(mockSetUiState).toHaveBeenCalledWith(UiStates.TRANSACTION_SUCCESS);
  });

  it('Approve sends nothing without a valid session', async () => {
    mockValidateSession.mockResolvedValue(false);
    render(<AdvancedTransaction />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(mockSetBusy).toHaveBeenLastCalledWith(false));
    expect(mockExecute).not.toHaveBeenCalled();
    expect(mockSendTxn).not.toHaveBeenCalled();
  });

  it('a failed Approve says so and offers Try again', async () => {
    mockExecute.mockRejectedValue(new Error('reverted'));
    render(<AdvancedTransaction />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

    expect(
      await screen.findByText('Couldn’t complete the transaction. Try again.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(mockSendTxn).not.toHaveBeenCalled();
  });

  it(`${reject} tells the app the user rejected the transaction`, () => {
    render(<AdvancedTransaction />);
    fireEvent.click(screen.getByRole('button', { name: reject }));

    expect(mockSendError).toHaveBeenCalledWith(
      'User Rejected the Transaction',
      REDIRECT_URI,
      UTM,
      mockSetUiState,
    );
    expect(mockExecute).not.toHaveBeenCalled();
  });
});
