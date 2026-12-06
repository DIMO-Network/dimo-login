/**
 * The error screen an app DID's refused request shows (DevCredentialsContext
 * sets appDidRefusal): the reason, in words a person can pass on.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';

import { ErrorScreen } from '../../components/Shared/ErrorScreen';
import type { AllParams } from '../../types';
import { useErrorHandler } from '../useErrorHandler';

const REFUSED = {
  clientId: 'did:dimo:appappappappappappappapp',
  redirectUri: 'https://fleet.example/cb',
  waitingForDevLicense: false,
  invalidCredentials: true,
} as unknown as AllParams;

// As App renders it: the hook's error on the error screen.
const Refused = ({ params }: { params: AllParams }) => {
  const { error } = useErrorHandler({ params });
  return <ErrorScreen title={error!.title} message={error!.message} />;
};

const shown = (params: Partial<AllParams>) => {
  render(<Refused params={{ ...REFUSED, ...params }} />);
  return {
    title: screen.getByRole('heading').textContent,
    message: screen.getByRole('alert').querySelector('p')!.textContent,
  };
};

it.each([
  ['no_profile', 'It hasn’t published its name and redirect URIs on DIMO'],
  ['invalid_profile', 'The name or redirect URIs it published on DIMO aren’t valid'],
  ['redirect_unlisted', 'It asked to send you back to an address it hasn’t published'],
  ['jkt_invalid', 'It didn’t send a valid key for this sign-in'],
] as const)('says why an app DID was refused (%s)', (appDidRefusal, says) => {
  const { title, message } = shown({ appDidRefusal });

  expect(title).toBe('This app isn’t set up correctly');
  expect(message).toContain(says);
  expect(message).toContain('Please contact the app’s support team.');
});

it('says the app couldn’t be checked when the directory didn’t answer: start again', () => {
  const { title, message } = shown({ credentialsUnavailable: true });

  expect(title).toBe('We couldn’t check this app');
  expect(message).toContain('Check your connection and start again from the app.');
});

it('keeps the general message for a refusal with no reason (a v1 license, or the gate)', () => {
  const { title, message } = shown({});

  expect(title).toBe('This app isn’t set up correctly');
  expect(message).toBe(
    'Its DIMO credentials couldn’t be verified, so you can’t sign in or share from here. Please contact the app’s support team.',
  );
});

it("puts the caller's origin first: another page can't open the app's sign-in", () => {
  const { title } = shown({ untrustedCaller: true, appDidRefusal: 'redirect_unlisted' });

  expect(title).toBe('This page can’t open this sign-in');
});
