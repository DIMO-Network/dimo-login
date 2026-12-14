/**
 * A sale's code, shown for the person to hand over: named by its label, and
 * copied where the browser allows it, with what happened announced.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { TransferCode } from '../TransferCode';

const CODE = 'eyJ2IjoxLCJjYXIiOiJkaWQ6ZGltbzp3ZWVrZW5kIn0';

const withClipboard = (writeText: () => Promise<void>) =>
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn(writeText) },
    configurable: true,
  });

afterEach(() => {
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
});

it('names the code by its label', () => {
  render(<TransferCode label="Transfer code" code={CODE} />);

  const figure = screen.getByRole('figure', { name: 'Transfer code' });
  expect(figure).toHaveTextContent(CODE);
});

it('copies the code and says so in a polite live region', async () => {
  withClipboard(() => Promise.resolve());
  render(<TransferCode label="Transfer code" code={CODE} />);

  fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));

  expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith(CODE);
  const live = screen.getByRole('status');
  expect(live).toHaveAttribute('aria-live', 'polite');
  expect(live).toHaveTextContent('Copied');
});

it('asks the person to select and copy it when the clipboard refuses', async () => {
  withClipboard(() => Promise.reject(new Error('denied')));
  render(<TransferCode label="Transfer code" code={CODE} />);

  fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));

  expect(await screen.findByRole('status')).toHaveTextContent(
    'Couldn’t copy. Select the code and copy it.',
  );
  expect(screen.getByRole('button', { name: 'Copy code' })).toBeInTheDocument();
});
