import {
  finalizeCar,
  getCarNeed,
  getCarStatuses,
  getMintPayload,
  getMintStatus,
  getNeedBeforeConnecting,
  getTeslaSettings,
  listTeslaCars,
  reauthenticateTesla,
  startCarData,
  submitMint,
  teslaReason,
  verifyCar,
} from '../teslaOracleService';

const VIN = '7SAYGDEE1SA000001';
const ORACLE = 'https://tesla-oracle.dev.dimo.zone';
const fetchMock = vi.fn();

const answer = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValue(
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  );
const sent = () => {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return {
    url,
    method: init.method,
    auth: (init.headers as Record<string, string>).Authorization,
    body: init.body ? JSON.parse(init.body as string) : undefined,
  };
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('requests', () => {
  it('uses the production oracle in production, and an override when set', async () => {
    answer({});
    vi.stubEnv('REACT_APP_ENVIRONMENT', 'prod');
    await getTeslaSettings('jwt');
    expect(sent().url).toBe('https://tesla-oracle.dimo.zone/v1/settings');

    fetchMock.mockClear();
    answer({});
    vi.stubEnv('REACT_APP_TESLA_ORACLE_URL', 'http://localhost:4000');
    await getTeslaSettings('jwt');
    expect(sent().url).toBe('http://localhost:4000/v1/settings');
  });

  it.each([
    ['/v1/vehicles', listTeslaCars],
    ['/v1/reauthenticate', reauthenticateTesla],
  ])('%s trades the code for cars', async (path, trade) => {
    answer({
      vehicles: [
        {
          externalId: '1',
          vin: VIN,
          definition: {
            id: 'tesla_model-y_2025',
            make: 'Tesla',
            model: 'Model Y',
            year: 2025,
          },
        },
      ],
    });
    expect(await trade('the-code', 'https://login.example/v1', 'jwt')).toEqual([
      {
        vin: VIN,
        definitionId: 'tesla_model-y_2025',
        make: 'Tesla',
        model: 'Model Y',
        year: 2025,
      },
    ]);
    expect(sent()).toEqual({
      url: `${ORACLE}${path}`,
      method: 'POST',
      auth: 'Bearer jwt',
      body: { authorizationCode: 'the-code', redirectUri: 'https://login.example/v1' },
    });
  });

  it('reads an account with no cars as an empty list', async () => {
    answer({ vehicles: null });
    expect(await listTeslaCars('c', 'r', 'jwt')).toEqual([]);
  });

  it('sorts cars by whose they are', async () => {
    answer({
      active: [{ vin: 'A', vehicleTokenId: 11, sdTokenId: 1 }],
      disconnected: [{ vin: 'B', vehicleTokenId: 12 }],
      new: ['C'],
    });
    expect(await getCarStatuses(['A', 'B', 'C', 'D'], 'jwt')).toEqual({
      A: { status: 'connected', tokenId: 11 },
      B: { status: 'disconnected', tokenId: 12 },
      C: { status: 'new' },
      D: { status: 'elsewhere' },
    });
    expect(sent().body).toEqual({ vins: ['A', 'B', 'C', 'D'] });
  });

  it.each([
    ['open_tesla_deeplink', 'key'],
    ['prompt_toggle', 'toggle'],
    ['update_firmware', 'firmware'],
    ['set_telemetry_config', undefined],
    [undefined, undefined],
  ])('reads %s as needing %s before connecting', async (action, need) => {
    answer({ added: false, status: 'Unpaired', action });
    expect(await getNeedBeforeConnecting(VIN, 'jwt')).toBe(need);
    expect(sent().url).toBe(`${ORACLE}/v1/virtual-key?vin=${VIN}`);
  });

  it.each([
    ['open_tesla_deeplink', 'key'],
    ['login_required', 'login'],
    ['missing_scopes', 'scopes'],
    ['telemetry_configured', undefined],
  ])('reads %s as a connected car needing %s', async (action, need) => {
    answer({ action });
    expect(await getCarNeed(42, 'jwt')).toBe(need);
    expect(sent().url).toBe(`${ORACLE}/v1/42/status`);
  });

  it('treats a sign-in Tesla did not renew as a passing failure', async () => {
    answer({ action: 'retry_refresh' });
    await expect(getCarNeed(42, 'jwt')).rejects.toMatchObject({
      reason: 'tesla_unavailable',
    });
  });

  it('verifies a new car, one to reconnect, and one only left to finalize', async () => {
    answer({ statuses: [{ vin: VIN, status: 'Success', details: 'Ready to mint' }] });
    expect(await verifyCar(VIN, undefined, 'jwt')).toBe('mint');
    expect(sent().body).toEqual({ vins: [{ vin: VIN }] });

    fetchMock.mockClear();
    answer({
      statuses: [{ vin: VIN, status: 'Success', details: 'Ready to finalize' }],
    });
    expect(await verifyCar(VIN, 42, 'jwt')).toBe('finalize');
    expect(sent().body).toEqual({ vins: [{ vin: VIN, vehicleTokenId: 42 }] });

    answer({ statuses: [{ vin: VIN, status: 'Unknown', details: 'Unknown' }] });
    await expect(verifyCar(VIN, undefined, 'jwt')).rejects.toMatchObject({
      reason: 'vin_not_onboardable',
    });
  });

  it('fetches what to sign, and sends the signature with no sharing', async () => {
    answer({ vinMintingData: [{ vin: VIN, typedData: { primaryType: 'X' } }] });
    expect(await getMintPayload(VIN, 'jwt')).toEqual({ primaryType: 'X' });

    fetchMock.mockClear();
    answer({ statuses: [{ vin: VIN, status: 'Pending', details: 'MintSubmitPending' }] });
    await submitMint(VIN, { primaryType: 'X' }, '0xsig', 'jwt');
    expect(sent().body).toEqual({
      vinMintingData: [{ vin: VIN, typedData: { primaryType: 'X' }, signature: '0xsig' }],
    });

    answer({ statuses: [{ vin: VIN, status: 'Failure', details: 'MintSubmitFailure' }] });
    await expect(submitMint(VIN, {}, '0xsig', 'jwt')).rejects.toMatchObject({
      reason: 'unknown',
    });
  });

  it.each([
    ['Success', 'success'],
    ['Failure', 'failure'],
    ['Pending', 'pending'],
    ['Unknown', 'pending'],
  ])('reads mint status %s as %s', async (status, expected) => {
    answer({ statuses: [{ vin: VIN, status, details: '' }] });
    expect(await getMintStatus(VIN, 'jwt')).toBe(expected);
  });

  it('finalizes to the vehicle token ID, and starts data', async () => {
    answer({ vehicles: [{ vin: VIN, vehicleTokenId: 500001, syntheticTokenId: 1 }] });
    expect(await finalizeCar(VIN, 'jwt')).toBe(500001);

    fetchMock.mockClear();
    answer({ message: 'ok' });
    await startCarData(500001, 'jwt');
    expect(sent()).toMatchObject({
      url: `${ORACLE}/v1/telemetry/500001/start`,
      method: 'POST',
    });
  });
});

describe('errors', () => {
  it.each([
    [401, { code: 401, reason: 'missing_scopes' }, 'missing_scopes'],
    [403, { error: 'x', reason: 'tesla_login_required' }, 'tesla_login_required'],
    [409, { reason: 'telemetry_limit' }, 'telemetry_limit'],
    // The DIMO token's own refusal is plain text.
    [401, 'Invalid or expired JWT', 'session_expired'],
    [502, '<html>bad gateway</html>', 'tesla_unavailable'],
    [500, { reason: 'something_new' }, 'unknown'],
    [200, 'not json', 'unknown'],
  ])('%s %j is %s', async (status, body, reason) => {
    answer(body, status);
    await expect(getTeslaSettings('jwt')).rejects.toMatchObject({ reason });
  });

  it('reads no answer as a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(getTeslaSettings('jwt')).rejects.toMatchObject({ reason: 'network' });
  });

  it('gives up on a call that hangs', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url, { signal }: RequestInit) =>
        new Promise((_resolve, reject) =>
          signal!.addEventListener('abort', () => reject(signal!.reason)),
        ),
    );
    const result = getTeslaSettings('jwt').catch(teslaReason);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await result).toBe('network');
    vi.useRealTimers();
  });

  it('never repeats the VIN, the code or the server’s text', async () => {
    answer({ error: `VIN ${VIN} is not minted yet`, reason: 'not_minted' }, 400);
    const error = (await finalizeCar(VIN, 'jwt').catch((e: unknown) => e)) as Error;
    expect(error.message).toBe('tesla-oracle: not_minted (400)');

    answer({ message: 'bad code secret-code', reason: 'invalid_auth_code' }, 400);
    const codeError = (await listTeslaCars('secret-code', 'r', 'jwt').catch(
      (e: unknown) => e,
    )) as Error;
    expect(codeError.message).not.toContain('secret-code');
  });
});
