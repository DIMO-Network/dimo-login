import {
  searchDeviceDefinitions,
  vehicleNameFromDefinitionId,
} from '../deviceDefinitionsService';

const BRONCO = {
  id: 'ford_bronco_2021',
  legacy_ksuid: 'ford_bronco_2021',
  name: '2021 Ford Bronco',
  make: 'Ford',
  model: 'Bronco',
  year: 2021,
  imageUrl: '',
};

describe('searchDeviceDefinitions', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for one page and answers it with the paging', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            deviceDefinitions: [BRONCO],
            pagination: { page: 2, pageSize: 20, totalItems: 21, totalPages: 2 },
          }),
        ),
    );
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;

    const page = await searchDeviceDefinitions({ query: 'ford bronco', page: 2 }, signal);

    expect(page).toEqual({ definitions: [BRONCO], page: 2, totalPages: 2 });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    const asked = new URL(url);
    expect(asked.pathname).toBe('/device-definitions/search');
    expect(Object.fromEntries(asked.searchParams)).toEqual({
      query: 'ford bronco',
      page: '2',
      pageSize: '20',
    });
    expect(init.signal).toBe(signal);
  });

  it('throws when the search fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 500 })),
    );
    await expect(searchDeviceDefinitions({ query: 'ford', page: 1 })).rejects.toThrow(
      'Device definition search failed (500)',
    );
  });
});

describe('vehicleNameFromDefinitionId', () => {
  it('puts the year first, as vehicle names do', () => {
    expect(vehicleNameFromDefinitionId('ford_bronco_2021')).toBe('2021 Ford Bronco');
    expect(vehicleNameFromDefinitionId('tesla_model-3_2021')).toBe('2021 Tesla Model-3');
  });

  it('leaves a model number alone when the id has no year', () => {
    expect(vehicleNameFromDefinitionId('peugeot_3008')).toBe('Peugeot 3008');
    expect(vehicleNameFromDefinitionId('peugeot_3008_2021')).toBe('2021 Peugeot 3008');
  });
});
