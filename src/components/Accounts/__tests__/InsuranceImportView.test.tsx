/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../../services/canopyService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/canopyService')>()),
  loadCanopyConnect: vi.fn(),
}));
// AuthContext pulls in the wallet stack; the view only reads the account address.
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({
    user: { smartContractAddress: '0xabc0000000000000000000000000000000000001' },
  }),
}));

import type { CanopyCreateOptions, CanopyHandler } from '../../../models/canopy';
import { translateText, type Text } from '../../../i18n';
import { loadCanopyConnect } from '../../../services/canopyService';
import { InsuranceImportView } from '../InsuranceImportView';

const mockedLoad = vi.mocked(loadCanopyConnect);
const handler: CanopyHandler = { open: vi.fn(), close: vi.fn(), destroy: vi.fn() };
let createOptions: CanopyCreateOptions | undefined;
let creates = 0;

// Mocks are reset before each test (vite.config.mts), so set them up here.
beforeEach(() => {
  createOptions = undefined;
  creates = 0;
  mockedLoad.mockResolvedValue({
    create: (options: CanopyCreateOptions) => {
      createOptions = options;
      creates += 1;
      return handler;
    },
  });
});

const renderMounted = async (
  props: Partial<React.ComponentProps<typeof InsuranceImportView>> = {},
  wrapper?: React.JSXElementConstructor<{ children: React.ReactNode }>,
) => {
  const onConnected = vi.fn();
  const onClose = vi.fn<(errorMessage?: Text) => void>();
  const utils = render(
    <InsuranceImportView
      publicAlias="dimo-toyota"
      clientId="0xc11e000000000000000000000000000000000001"
      brandName="Toyota"
      onConnected={onConnected}
      onClose={onClose}
      {...props}
    />,
    { wrapper },
  );
  await waitFor(() => expect(createOptions).toBeDefined());
  return { ...utils, onConnected, onClose };
};

it('mounts the OEM Canopy link inline, tagging the pull with account, license and brand', async () => {
  await renderMounted();
  expect(createOptions).toMatchObject({
    publicAlias: 'dimo-toyota',
    modal: false,
    hideCloseButton: true,
    pullMetaData: {
      dimo_account: '0xabc0000000000000000000000000000000000001',
      client_id: '0xc11e000000000000000000000000000000000001',
      brand: 'Toyota',
    },
  });
  expect(createOptions!.mount).toBe(screen.getByTestId('canopy-inline'));
});

it('starts keyboard focus on Back', async () => {
  await renderMounted();
  expect(screen.getByRole('button', { name: 'Back' })).toHaveFocus();
});

it('closes without a result when Back is clicked before connecting', async () => {
  const { onClose, onConnected } = await renderMounted();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(onClose).toHaveBeenCalledWith();
  expect(onConnected).not.toHaveBeenCalled();
});

it('reports the pull and switches Back to Done after the insurer login succeeds', async () => {
  const { onClose, onConnected } = await renderMounted();
  act(() => createOptions!.onAuthenticationSuccess!({ pull: { pull_id: 'pull_123' } }));
  expect(onConnected).toHaveBeenCalledWith('pull_123');
  expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(onClose).toHaveBeenCalledWith();
});

it('closes with a mapped message when Canopy exits with an error', async () => {
  const { onClose } = await renderMounted();
  act(() => createOptions!.onExit!({ error_code: 'PROVIDER_ERROR' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(translateText(onClose.mock.calls[0][0])).toBe(
    'Your insurer isn’t responding right now. Please try again later.',
  );
});

it('closes without an error when Canopy exits cleanly', async () => {
  const { onClose } = await renderMounted();
  act(() => createOptions!.onExit!(null));
  expect(onClose).toHaveBeenCalledWith();
});

it('ignores an error Canopy reports on exit after the insurer login succeeded', async () => {
  const { onClose, onConnected } = await renderMounted();
  act(() => createOptions!.onAuthenticationSuccess!({ pull: { pull_id: 'pull_123' } }));
  act(() => createOptions!.onExit!({ error_code: 'PROVIDER_ERROR' }));
  expect(onConnected).toHaveBeenCalledWith('pull_123');
  expect(onClose).toHaveBeenCalledWith();
});

it('ignores the exit error even when Canopy sends it before React re-renders', async () => {
  const { onClose } = await renderMounted();
  act(() => {
    createOptions!.onAuthenticationSuccess!({ pull: { pull_id: 'pull_123' } });
    createOptions!.onExit!({ error_code: 'PROVIDER_ERROR' });
  });
  expect(onClose).toHaveBeenCalledWith();
});

it('shows an unavailable message when the SDK fails to load', async () => {
  mockedLoad.mockRejectedValue(new Error('Failed to load Canopy Connect'));
  render(
    <InsuranceImportView
      publicAlias="dimo-toyota"
      onConnected={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Insurance import is unavailable right now.',
  );
  expect(screen.queryByTestId('canopy-inline')).not.toBeInTheDocument();
});

it('destroys the Canopy widget on unmount', async () => {
  const { unmount } = await renderMounted();
  unmount();
  expect(handler.destroy).toHaveBeenCalledTimes(1);
});

it('leaves one widget under StrictMode', async () => {
  const { unmount } = await renderMounted({}, React.StrictMode);
  // StrictMode mounts, unmounts and mounts again; the first SDK promise is
  // cancelled before it creates anything.
  await act(async () => {});
  expect(creates).toBe(1);
  unmount();
  expect(handler.destroy).toHaveBeenCalledTimes(1);
});
