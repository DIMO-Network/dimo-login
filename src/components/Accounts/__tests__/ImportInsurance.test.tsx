/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('../../../services/canopyService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/canopyService')>()),
  loadCanopyConnect: vi.fn(),
}));

import { message } from '../../../i18n';
import { loadCanopyConnect } from '../../../services/canopyService';
import { ImportInsurance, InsuranceImportStatus } from '../ImportInsurance';

const renderWith = (
  status: InsuranceImportStatus,
  publicAlias: string | null = 'dimo-toyota',
) => {
  const onStart = vi.fn();
  const onRetry = vi.fn();
  const utils = render(
    <ImportInsurance
      publicAlias={publicAlias}
      status={status}
      onStart={onStart}
      onRetry={onRetry}
    />,
  );
  return { ...utils, onStart, onRetry };
};

const importButton = () =>
  screen.queryByRole('button', { name: 'Import from your insurer' });

it('starts the import when the button is clicked', () => {
  const { onStart } = renderWith({ kind: 'idle' });
  expect(
    screen.getByRole('heading', { name: 'Add your insurance card' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      'Import your insurance card and policy documents directly from your insurer.',
    ),
  ).toBeInTheDocument();
  fireEvent.click(importButton()!);
  expect(onStart).toHaveBeenCalledTimes(1);
});

it("doesn't load Canopy's script until the user opts in", () => {
  renderWith({ kind: 'idle' });
  expect(loadCanopyConnect).not.toHaveBeenCalled();
});

it('shows the failure message and offers a new import', () => {
  const { onStart } = renderWith({
    kind: 'failed',
    message: 'Your insurer isn’t responding.',
  });
  expect(screen.getByRole('alert')).toHaveTextContent('Your insurer isn’t responding.');
  fireEvent.click(importButton()!);
  expect(onStart).toHaveBeenCalledTimes(1);
});

it('translates a failure kept as a key', () => {
  renderWith({ kind: 'failed', message: message('insurance.error.provider') });
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Your insurer isn’t responding right now. Please try again later.',
  );
});

it('retries the same pull when the claim never reached the oracle', () => {
  const { onStart, onRetry } = renderWith({
    kind: 'failed',
    message: message('insurance.error.unreachable'),
    retryable: true,
  });
  expect(screen.getByRole('alert')).toHaveTextContent(
    'We couldn’t reach DIMO to import your documents. Please try again.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(onRetry).toHaveBeenCalledTimes(1);
  expect(onStart).not.toHaveBeenCalled();
  expect(importButton()).not.toBeInTheDocument();
});

it('renders nothing when no Canopy alias is configured', () => {
  const { container } = renderWith({ kind: 'idle' }, null);
  expect(container).toBeEmptyDOMElement();
});

it('shows the import in progress without the button', () => {
  renderWith({ kind: 'importing' });
  expect(screen.getByRole('status')).toHaveTextContent(
    'Importing your insurance documents…',
  );
  expect(screen.getByText('This usually takes less than a minute.')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('says when the import is taking longer than usual and the user can go on', () => {
  renderWith({ kind: 'importing', slow: true });
  expect(
    screen.getByText(/taking longer than usual. You can continue/),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('counts the documents added to the glovebox', () => {
  renderWith({ kind: 'imported', documents: 4 });
  expect(screen.getByText('Insurance documents added')).toBeInTheDocument();
  expect(
    screen.getByText('4 documents are now in your DIMO glovebox, ready to share.'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('says "document" for a single one', () => {
  renderWith({ kind: 'imported', documents: 1 });
  expect(
    screen.getByText('1 document is now in your DIMO glovebox, ready to share.'),
  ).toBeInTheDocument();
});

it('offers another insurer when the account had no auto policy', () => {
  const { onStart } = renderWith({ kind: 'imported', documents: 0 });
  expect(screen.getByText('No auto insurance found')).toBeInTheDocument();
  expect(
    screen.getByText(
      'We didn’t find an auto policy with that insurer. Try another insurer account.',
    ),
  ).toBeInTheDocument();
  fireEvent.click(importButton()!);
  expect(onStart).toHaveBeenCalledTimes(1);
});
