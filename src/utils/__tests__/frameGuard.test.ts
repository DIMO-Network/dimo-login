import {
  ownWindowUrl,
  rememberEmbedParams,
  resetEmbedParams,
  signingInFrame,
  SIGNING_STATES,
} from '../frameGuard';
import { UiStates } from '../../enums';

/** Puts this page in another site's frame, as the browser shows it. */
const frame = () => vi.stubGlobal('top', {});

const CLIENT_ID = '0xb92d74B468B4047289AEa7c9B953066E39768C16';
const REDIRECT_URI = 'https://app.example/callback';

beforeEach(() => {
  resetEmbedParams();
  window.history.pushState({}, '', '/');
});
afterEach(() => vi.unstubAllGlobals());

describe('signingInFrame', () => {
  it.each([...SIGNING_STATES])('stops %s embedded', (state) => {
    frame();
    expect(signingInFrame(state)).toBe(true);
    expect(signingInFrame(UiStates.EMAIL_INPUT, state)).toBe(true);
  });

  it('stops the pages that change the account, too', () => {
    frame();
    expect(signingInFrame(UiStates.CONNECTED_APPS)).toBe(true);
    expect(signingInFrame(UiStates.PHONE_NUMBER)).toBe(true);
  });

  // window.open(url, 'name') onto a frame of that name gives it an opener.
  it.each([...SIGNING_STATES])('stops %s in a frame that has an opener', (state) => {
    frame();
    vi.stubGlobal('opener', {});
    expect(signingInFrame(state)).toBe(true);
  });

  it.each([...SIGNING_STATES])(
    'lets %s run in a page of its own, or a popup',
    (state) => {
      expect(signingInFrame(state)).toBe(false);
      vi.stubGlobal('opener', {});
      expect(signingInFrame(state)).toBe(false);
    },
  );

  it.each([
    UiStates.EMAIL_INPUT,
    UiStates.OTP_INPUT,
    UiStates.PASSKEY_LOGIN,
    UiStates.PASSKEY_GENERATOR,
    UiStates.EMAIL_CONSENT,
    UiStates.SUCCESS,
    UiStates.LOGOUT,
    UiStates.APP_SIGN_IN,
    UiStates.TRANSACTION_CANCELLED,
    UiStates.VEHICLES_SHARED_SUCCESS,
  ])('lets sign-in screen %s run embedded', (state) => {
    frame();
    expect(signingInFrame(state, undefined, null)).toBe(false);
  });
});

describe('ownWindowUrl', () => {
  it('carries the embedded page’s own address when it had the settings', () => {
    const search = `?clientId=${CLIENT_ID}&redirectUri=${encodeURIComponent(REDIRECT_URI)}&entryState=VEHICLE_MANAGER`;
    window.history.pushState({}, '', `/${search}`);
    expect(ownWindowUrl('VEHICLE_MANAGER')).toBe(`${window.location.origin}/${search}`);
  });

  it('is null with no settings at all', () => {
    expect(ownWindowUrl('VEHICLE_MANAGER')).toBeNull();
  });

  it('builds the redirect-mode link from what the app sent', () => {
    rememberEmbedParams({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT_URI,
      entryState: 'VEHICLE_MANAGER',
      brandName: undefined,
    });
    rememberEmbedParams({
      permissionTemplateId: '1',
      vehicles: ['12', '34'],
      onboarding: '',
      cloudEvent: [{ eventType: 'dimo.document.vehicle.registration', ids: ['a%b'] }],
      transactionData: { address: '0x1', abi: [], functionName: 'f', args: [] },
    });
    const url = new URL(ownWindowUrl('VEHICLE_MANAGER')!);
    expect(url.origin + url.pathname).toBe(`${window.location.origin}/`);
    const q = url.searchParams;
    expect(q.get('clientId')).toBe(CLIENT_ID);
    expect(q.get('redirectUri')).toBe(REDIRECT_URI);
    expect(q.get('entryState')).toBe('VEHICLE_MANAGER');
    expect(q.get('permissionTemplateId')).toBe('1');
    expect(q.getAll('vehicles')).toEqual(['12', '34']);
    expect(q.has('brandName')).toBe(false);
    expect(q.has('onboarding')).toBe(false);
    // Read back the way useParamsHandler reads the SDK's redirect params.
    expect(JSON.parse(decodeURIComponent(q.get('cloudEvent')!))).toEqual([
      { eventType: 'dimo.document.vehicle.registration', ids: ['a%b'] },
    ]);
    expect(JSON.parse(decodeURIComponent(q.get('transactionData')!))).toEqual({
      address: '0x1',
      abi: [],
      functionName: 'f',
      args: [],
    });
  });

  it('is null for data that isn’t JSON, rather than a link that drops it', () => {
    rememberEmbedParams({ clientId: CLIENT_ID, redirectUri: REDIRECT_URI });
    rememberEmbedParams({ transactionData: { value: BigInt(1) } });
    expect(ownWindowUrl('VEHICLE_MANAGER')).toBeNull();
  });

  it.each([
    'PROVISION_DEVELOPER_LICENSE',
    'CONNECTED_APPS',
    'PHONE_NUMBER',
    // A link's transaction or signature needs the app's page as its referrer,
    // and a window opened from here has none (linkRequester).
    'ADVANCED_TRANSACTION',
    'SIGN_MESSAGE',
  ])('is null for %s, which answers only the page that opened it', (state) => {
    rememberEmbedParams({ clientId: CLIENT_ID, redirectUri: REDIRECT_URI });
    expect(ownWindowUrl(state)).toBeNull();
  });
});
