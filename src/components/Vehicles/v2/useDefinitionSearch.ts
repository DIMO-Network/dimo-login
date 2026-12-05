import { useCallback, useEffect, useRef, useState } from 'react';

import type { DeviceDefinition } from '../../../models/deviceDefinitions';
import { searchDeviceDefinitions } from '../../../services/deviceDefinitionsService';

/** How long the typing must pause before a search, as DIMO Driver waits. */
export const SEARCH_DEBOUNCE_MS = 250;

type SearchState = {
  /** The text the results are for. */
  term: string;
  definitions: DeviceDefinition[];
  /** The last page in, 0 before the first. */
  page: number;
  totalPages: number;
  loading: boolean;
  failed: boolean;
};

const EMPTY: SearchState = {
  term: '',
  definitions: [],
  page: 0,
  totalPages: 0,
  loading: false,
  failed: false,
};

/**
 * The device definition search of the v2 add-a-vehicle screen, ported from
 * DIMO Driver's VehicleDefinitionModal: it searches once the typing has paused
 * for SEARCH_DEBOUNCE_MS, a page at a time (loadMore adds the next page
 * below), and answers only the latest search: an older one is aborted and its
 * answer dropped. Empty text searches nothing.
 */
export const useDefinitionSearch = (query: string) => {
  const [debounced, setDebounced] = useState(() => query.trim());
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const [state, setState] = useState<SearchState>(EMPTY);
  const request = useRef<AbortController | null>(null);

  const fetchPage = useCallback((term: string, page: number) => {
    request.current?.abort();
    request.current = null;
    if (!term) {
      setState(EMPTY);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setState((current) =>
      page === 1
        ? { ...EMPTY, term, loading: true }
        : { ...current, loading: true, failed: false },
    );
    searchDeviceDefinitions({ query: term, page }, controller.signal).then(
      (result) => {
        if (request.current !== controller) return;
        request.current = null;
        setState((current) => ({
          term,
          definitions:
            page === 1
              ? result.definitions
              : [...current.definitions, ...result.definitions],
          page: result.page,
          totalPages: result.totalPages,
          loading: false,
          failed: false,
        }));
      },
      () => {
        if (request.current !== controller) return;
        request.current = null;
        setState((current) => ({ ...current, loading: false, failed: true }));
      },
    );
  }, []);

  useEffect(() => {
    fetchPage(debounced, 1);
  }, [debounced, fetchPage]);
  useEffect(() => () => request.current?.abort(), []);

  const { term, definitions, page, totalPages, loading, failed } = state;
  const hasMore = page > 0 && page < totalPages;
  return {
    definitions,
    loading,
    failed,
    hasMore,
    /** The search came back with nothing for the text. */
    noMatch: !!term && page > 0 && !loading && !failed && definitions.length === 0,
    loadMore: () => {
      if (!loading && !failed && hasMore) fetchPage(term, page + 1);
    },
    /** Asks again for the page that failed. */
    retry: () => {
      if (failed) fetchPage(term, page + 1);
    },
  };
};
