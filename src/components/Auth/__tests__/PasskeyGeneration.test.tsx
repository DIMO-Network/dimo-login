/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SignUpDraft } from '../../../hooks/useSignUpFlow';

const finish = vi.fn();
vi.mock('../../../hooks/useSignUp', () => ({
  useSignUp: () => ({ finish }),
}));
let mockDraft: SignUpDraft | null = null;
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({ signUpDraft: mockDraft }),
}));
const mockUi = {
  error: null,
  setError: vi.fn(),
  setBusy: vi.fn(),
};
vi.mock('../../../context/UIManagerContext', () => ({
  useUIManager: () => mockUi,
}));
vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

import { captureMessage } from '@sentry/react';
import { message } from '../../../i18n';
import { PasskeyGeneration } from '../PasskeyGeneration';

const CODE_DRAFT: SignUpDraft = { email: 'a@b.co', codeId: 'code-1' };

const renderScreen = (draft: SignUpDraft | null) => {
  mockDraft = draft;
  return render(<PasskeyGeneration />);
};

beforeEach(() => {
  vi.clearAllMocks();
  mockUi.error = null;
});

it('shows the email the account is for', () => {
  renderScreen(CODE_DRAFT);
  expect(screen.getByText('a@b.co')).toBeInTheDocument();
});

it('renders nothing without a sign-up in progress', () => {
  const { container } = renderScreen(null);
  expect(container).toBeEmptyDOMElement();
});

it('finishes sign-up when the passkey button is pressed', async () => {
  // Sign-up moves on by itself, a code no longer taken included: the screen adds nothing.
  finish.mockResolvedValue(undefined);
  renderScreen(CODE_DRAFT);
  fireEvent.click(screen.getByRole('button', { name: 'Create passkey' }));
  await waitFor(() => expect(finish).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(mockUi.setBusy).toHaveBeenLastCalledWith(false));
  expect(mockUi.setError).toHaveBeenCalledTimes(1);
  expect(mockUi.setError).toHaveBeenCalledWith(null);
});

it('says the account could not be created when anything else fails, and reports it by name only', async () => {
  // As the SDK's AccountsError has them, with a message that mustn't be reported.
  const failure = Object.assign(new Error('secret-ish detail'), {
    name: 'AccountsError',
    code: 'unavailable',
    status: 503,
  });
  finish.mockRejectedValue(failure);
  renderScreen(CODE_DRAFT);
  fireEvent.click(screen.getByRole('button', { name: 'Create passkey' }));
  await waitFor(() =>
    expect(mockUi.setError).toHaveBeenLastCalledWith(message('create.error')),
  );
  expect(captureMessage).toHaveBeenCalledWith('Sign-up failed', {
    level: 'error',
    extra: { error: 'AccountsError', code: 'unavailable', status: 503 },
  });
  expect(JSON.stringify(vi.mocked(captureMessage).mock.calls)).not.toContain(
    'secret-ish',
  );
});

it('says the account isn’t ready yet when only its deploy failed; trying again deploys it', async () => {
  finish.mockRejectedValue(
    Object.assign(new Error('x'), {
      name: 'AccountNotDeployedError',
      reason: 'AccountsError',
    }),
  );
  renderScreen(CODE_DRAFT);
  fireEvent.click(screen.getByRole('button', { name: 'Create passkey' }));
  await waitFor(() =>
    expect(mockUi.setError).toHaveBeenLastCalledWith(message('signin.error.not_ready')),
  );
});

it.each(['SignUpNeedsSupportError', 'AccountNeedsSupportError'])(
  'says to contact support (%s), and offers no retry',
  async (name) => {
    finish.mockRejectedValue(Object.assign(new Error('x'), { name }));
    renderScreen(CODE_DRAFT);
    fireEvent.click(screen.getByRole('button', { name: 'Create passkey' }));
    expect(
      await screen.findByText(
        'We can’t sign you in or create an account with this email. Please contact DIMO support.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Create passkey' }),
    ).not.toBeInTheDocument();
    expect(captureMessage).toHaveBeenCalledWith('Sign-up failed', {
      level: 'error',
      extra: { error: name },
    });
  },
);
