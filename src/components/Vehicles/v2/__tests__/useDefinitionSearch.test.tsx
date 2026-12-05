/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import { act, renderHook } from '@testing-library/react';

vi.mock('../../../../services/deviceDefinitionsService', () => ({
  searchDeviceDefinitions: vi.fn(),
}));

import { searchDeviceDefinitions } from '../../../../services/deviceDefinitionsService';
import type { DeviceDefinition } from '../../../../models/deviceDefinitions';
import { SEARCH_DEBOUNCE_MS, useDefinitionSearch } from '../useDefinitionSearch';

const definition = (year: number): DeviceDefinition => ({
  id: `ford_bronco_${year}`,
  name: `${year} Ford Bronco`,
  make: 'Ford',
  model: 'Bronco',
  year,
});

/** Lets the mocked search's promise settle and React apply it. */
const settle = () => act(async () => {});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('searches once the typing has paused for 250 ms, for the last text only', async () => {
  vi.mocked(searchDeviceDefinitions).mockResolvedValue({
    definitions: [definition(2021)],
    page: 1,
    totalPages: 1,
  });
  const { result, rerender } = renderHook(({ query }) => useDefinitionSearch(query), {
    initialProps: { query: '' },
  });

  rerender({ query: 'f' });
  act(() => vi.advanceTimersByTime(100));
  rerender({ query: 'fo' });
  act(() => vi.advanceTimersByTime(100));
  rerender({ query: 'ford bronco ' });
  act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 1));
  expect(searchDeviceDefinitions).not.toHaveBeenCalled();

  act(() => vi.advanceTimersByTime(1));
  await settle();

  expect(searchDeviceDefinitions).toHaveBeenCalledTimes(1);
  expect(searchDeviceDefinitions).toHaveBeenCalledWith(
    { query: 'ford bronco', page: 1 },
    expect.any(AbortSignal),
  );
  expect(result.current.definitions).toEqual([definition(2021)]);
  expect(result.current.hasMore).toBe(false);
});

it('asks for nothing while the text is empty', async () => {
  const { result, rerender } = renderHook(({ query }) => useDefinitionSearch(query), {
    initialProps: { query: '' },
  });
  rerender({ query: '   ' });
  act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
  await settle();

  expect(searchDeviceDefinitions).not.toHaveBeenCalled();
  expect(result.current.definitions).toEqual([]);
  expect(result.current.noMatch).toBe(false);
});

it('pages: each next page is added below, until the last', async () => {
  vi.mocked(searchDeviceDefinitions).mockImplementation(async ({ page }) => ({
    definitions: [definition(2020 + page)],
    page,
    totalPages: 2,
  }));
  const { result } = renderHook(() => useDefinitionSearch('bronco'));
  await settle();
  expect(result.current.hasMore).toBe(true);

  act(() => result.current.loadMore());
  await settle();

  expect(searchDeviceDefinitions).toHaveBeenLastCalledWith(
    { query: 'bronco', page: 2 },
    expect.any(AbortSignal),
  );
  expect(result.current.definitions).toEqual([definition(2021), definition(2022)]);
  expect(result.current.hasMore).toBe(false);

  // Nothing past the last page.
  act(() => result.current.loadMore());
  await settle();
  expect(searchDeviceDefinitions).toHaveBeenCalledTimes(2);
});

it('drops the answer to an older search', async () => {
  let answerOld!: (value: Awaited<ReturnType<typeof searchDeviceDefinitions>>) => void;
  vi.mocked(searchDeviceDefinitions)
    .mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)))
    .mockResolvedValueOnce({ definitions: [definition(2024)], page: 1, totalPages: 1 });
  const { result, rerender } = renderHook(({ query }) => useDefinitionSearch(query), {
    initialProps: { query: 'ford' },
  });
  rerender({ query: 'ford bronco' });
  act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
  await settle();

  answerOld({ definitions: [definition(1999)], page: 1, totalPages: 9 });
  await settle();

  expect(result.current.definitions).toEqual([definition(2024)]);
  expect(result.current.hasMore).toBe(false);
});

it('says when nothing matches, and offers to try a failed search again', async () => {
  vi.mocked(searchDeviceDefinitions)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ definitions: [], page: 1, totalPages: 0 });
  const { result } = renderHook(() => useDefinitionSearch('zzz'));
  await settle();
  expect(result.current.failed).toBe(true);
  expect(result.current.noMatch).toBe(false);

  act(() => result.current.retry());
  await settle();

  expect(searchDeviceDefinitions).toHaveBeenCalledTimes(2);
  expect(result.current.failed).toBe(false);
  expect(result.current.noMatch).toBe(true);
});
