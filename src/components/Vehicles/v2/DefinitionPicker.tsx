import React, { useCallback, useId, useState } from 'react';
import { CheckIcon, ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/16/solid';

import { useT } from '../../../i18n';
import type { DeviceDefinition } from '../../../models/deviceDefinitions';
import { Button, Dialog, Dots, Notice, TextField } from '../../ui';
import { cn } from '../../ui/cn';
import { useDefinitionSearch } from './useDefinitionSearch';

/**
 * The search sheet, ported from DIMO Driver's VehicleDefinitionModal: a
 * search field, then the matching definitions a page at a time. Picking one
 * closes it.
 */
const DefinitionSearch = ({
  onPick,
  onClose,
}: {
  onPick: (definition: DeviceDefinition) => void;
  onClose: () => void;
}) => {
  const t = useT();
  const [query, setQuery] = useState('');
  const search = useDefinitionSearch(query);

  return (
    <Dialog
      open
      onClose={onClose}
      variant="sheet"
      title={t('add.tab.make_model')}
      closeLabel={t('common.close')}
    >
      <TextField
        type="search"
        data-autofocus
        aria-label={t('add.tab.make_model')}
        placeholder={t('common.search_placeholder')}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onValueChange={setQuery}
        clearLabel={t('common.clear')}
      />
      {search.definitions.length > 0 && (
        <ul className="-mx-1 flex flex-col">
          {search.definitions.map((definition) => (
            <li key={definition.id}>
              <button
                type="button"
                onClick={() => onPick(definition)}
                className="flex w-full items-center justify-between gap-3 rounded-control px-2 py-2.5 text-left text-body-sm text-ink transition-colors hover:bg-control"
              >
                {definition.name}
                <ChevronRightIcon
                  className="size-4 shrink-0 text-muted"
                  aria-hidden="true"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      {search.noMatch && (
        <p role="status" className="text-body-sm text-muted">
          {t('cars.no_match')}
        </p>
      )}
      {search.failed && (
        <Notice tone="warning" role="alert">
          <p>{t('share.load_error.body')}</p>
          <Button variant="secondary" size="sm" className="mt-2" onClick={search.retry}>
            {t('common.try_again')}
          </Button>
        </Notice>
      )}
      {search.loading && (
        <span className="flex justify-center py-2 text-muted">
          <Dots />
        </span>
      )}
      {search.hasMore && !search.loading && (
        <Button variant="secondary" size="sm" onClick={search.loadMore}>
          {t('cars.more')}
        </Button>
      )}
    </Dialog>
  );
};

/**
 * Make, model and year, ported from DIMO Driver's MakeModelSection: a field
 * showing the picked definition (or Select), which opens the search.
 */
export const DefinitionPicker = ({
  selected,
  onPick,
  disabled = false,
}: {
  selected: DeviceDefinition | null;
  onPick: (definition: DeviceDefinition) => void;
  disabled?: boolean;
}) => {
  const t = useT();
  const labelId = useId();
  const valueId = useId();
  const [open, setOpen] = useState(false);
  // Stable, so the dialog doesn't move focus as the search re-renders.
  const close = useCallback(() => setOpen(false), []);

  return (
    <div className="flex flex-col gap-2">
      <span id={labelId} className="text-label text-muted">
        {t('add.tab.make_model')}
      </span>
      <button
        type="button"
        aria-labelledby={`${labelId} ${valueId}`}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="flex min-h-10 items-center justify-between gap-2 rounded-control border border-control-border bg-control px-3 text-left text-[14px] leading-5 transition-[border-color,box-shadow] hover:border-control-border-hover focus-visible:border-focus-ring focus-visible:outline-hidden focus-visible:ring-[3px] focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span id={valueId} className={cn(selected ? 'text-fg' : 'text-muted')}>
          {selected?.name ?? t('common.select_placeholder')}
        </span>
        {selected ? (
          <CheckIcon className="size-4 shrink-0 text-positive" aria-hidden="true" />
        ) : (
          <ChevronDownIcon className="size-4 shrink-0 text-muted" aria-hidden="true" />
        )}
      </button>
      {open && (
        <DefinitionSearch
          onClose={close}
          onPick={(definition) => {
            setOpen(false);
            onPick(definition);
          }}
        />
      )}
    </div>
  );
};
