/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * /connect-node over its real services and the SDK's real flows and clients, with
 * the network behind them in memory (world.ts). Only signing in is a stand-in.
 */
import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

vi.mock('../../../services/v2/cars', async (importOriginal) => ({
  CarsUnavailableError: (
    await importOriginal<typeof import('../../../services/v2/cars')>()
  ).CarsUnavailableError,
  openContext: vi.fn(),
  identityFor: vi.fn(),
  emailSessionForCars: vi.fn(),
}));
vi.mock('../../../services/v2/accountsV2', () => ({
  v2Config: () => ({ directoryUrl: 'https://did.example' }),
  forgetV2Session: vi.fn(),
}));
vi.mock('../../../services/walletLoader', () => ({ signInStepsWithSigner: vi.fn() }));
vi.hoisted(() => {
  process.env.REACT_APP_DIMO_IDENTITY_URL = 'https://identity.example/query';
});
vi.mock('../../../utils/reportOnce', () => ({ reportOnce: vi.fn() }));
const mockAuth = vi.hoisted(() => ({
  user: {
    subOrganizationId: 'sub-jun',
    smartContractAddress: '0x1111111111111111111111111111111111111111',
    email: 'jun@example.com',
  },
  jwt: 'relay-jwt',
  validateSession: vi.fn(),
  switchAccount: vi.fn(),
}));
vi.mock('../../../context/AuthContext', () => ({ useAuthContext: () => mockAuth }));
const mockUi = vi.hoisted(() => ({ setUiState: vi.fn(), setBusy: vi.fn() }));
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));

import { addCar, deleteCar } from '@dimo-network/transactions/accounts';

import {
  CarsUnavailableError,
  emailSessionForCars,
  identityFor,
  openContext,
} from '../../../services/v2/cars';
import { forgetNaming } from '../../../services/v2/nodeCars';
import { signInStepsWithSigner } from '../../../services/walletLoader';
import { reportOnce } from '../../../utils/reportOnce';
import { releaseLocks } from '../../../setupTests';
import { takeConnectLink } from '../../../utils/connectNodePage';
import { ConnectNode } from '../ConnectNode';
import { clearDraft } from '../draft';
import {
  CODE,
  DIRECTORY,
  HOST,
  makeWorld,
  PERSON,
  RELAY,
  RELAY_DID,
  type World,
} from './world';

const CONSENT =
  'Send your car’s data to nodes.acme.com. The company that runs it will receive your car’s location, trips and readings from now on, and can keep them. DIMO keeps sending until you stop it. Stop any time under Connected nodes.';
const PUBLIC =
  'This is public. DIMO’s directory will show that this car uses nodes.acme.com, and keeps that in its history after you stop.';
const STOP =
  'New data stops within a minute. Data already sent stays with nodes.acme.com until you choose “Erase sent data” on this page. Deleting the car in the DIMO app doesn’t erase it there.';

let world: World;
beforeEach(async () => {
  localStorage.clear();
  process.env.REACT_APP_NODE_RELAY_URL = RELAY;
  world = await makeWorld();
  vi.stubGlobal('fetch', world.fetchImpl);
  mockAuth.jwt = 'relay-jwt';
  mockAuth.validateSession.mockResolvedValue(true);
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
  vi.mocked(openContext).mockImplementation(async () => world.ctx);
  vi.mocked(identityFor).mockImplementation(async () => world.session);
  vi.mocked(signInStepsWithSigner).mockImplementation(async () => world as never);
  // A session is kept for the page's life; each test is a page of its own.
  forgetNaming();
  clearDraft();
});
afterEach(async () => {
  cleanup();
  await world.idle();
  vi.unstubAllGlobals();
  delete process.env.REACT_APP_NODE_RELAY_URL;
  window.history.replaceState(null, '', '/');
  takeConnectLink();
});

const LINK = `#code=${CODE}&node=acme`;
const open = (link = LINK) => {
  window.history.replaceState(null, '', `/connect-node${link}`);
  takeConnectLink();
  return render(<ConnectNode />);
};
const text = (wanted: string) => (_: string, node: Element | null) =>
  node?.textContent === wanted &&
  [...node.children].every((c) => c.textContent !== wanted);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const choose = async (name = '2021 Ford Bronco') =>
  fireEvent.click(await screen.findByRole('radio', { name: new RegExp(name) }));
const connect = async (name?: string) => {
  await choose(name);
  fireEvent.click(button('Start sending'));
};
const connected = async () => {
  const view = open();
  await connect();
  await screen.findByRole('heading', { name: 'Connected' });
  return view;
};
/** The car the wallet's first vehicle got. */
const car = () => [...world.logs.keys()][0];

describe('before the person confirms', () => {
  it('shows the node by its hostname, what they agree to and that it is public, above the button', async () => {
    open();
    expect(await screen.findByRole('heading', { name: HOST })).toBeInTheDocument();
    const consent = screen.getByText(text(CONSENT));
    const isPublic = screen.getByText(text(PUBLIC));
    const start = button('Start sending');
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(consent.compareDocumentPosition(isPublic) & follows).toBeTruthy();
    const first = await screen.findByRole('radio', { name: /2021 Ford Bronco/ });
    expect(isPublic.compareDocumentPosition(first) & follows).toBeTruthy();
    expect(isPublic.compareDocumentPosition(start) & follows).toBeTruthy();
    expect(within(consent).getByText(HOST).tagName).toBe('B');
    expect(within(isPublic).getByText('This is public.').tagName).toBe('B');
  });

  it('says so when the cars can’t be read, and not that there are none', async () => {
    world.fail('identity POST');
    open();
    await screen.findByText('Couldn’t load your cars and nodes');
    expect(screen.queryByText('There are no cars in this account.')).toBeNull();
    world.mend();
    fireEvent.click(button('Try again'));
    expect(await screen.findByRole('radio', { name: /Ford/ })).toBeInTheDocument();
  });

  it('writes nothing and signs nothing: not on opening, not on choosing', async () => {
    open();
    await choose();
    await choose('2024 Kia EV6');
    expect(world.writes).toEqual([]);
    expect(openContext).not.toHaveBeenCalled();
    expect(identityFor).not.toHaveBeenCalled();
    expect(mockAuth.validateSession).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(world.reads.sort()).toEqual(['identity POST', 'relay GET', 'relay GET']);
  });

  it('the button does nothing until a car is chosen', async () => {
    open();
    await screen.findByRole('radio', { name: /Kia/ });
    fireEvent.click(button('Start sending'));
    expect(button('Start sending')).toHaveAttribute('aria-disabled', 'true');
    expect(world.writes).toEqual([]);
  });

  it('says so when the relay doesn’t know the link, and names nothing from it', async () => {
    world.codes.acme = 'a-new-code-123';
    open();
    expect(
      await screen.findByRole('heading', { name: 'This link isn’t valid' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/acme/)).not.toBeInTheDocument();
    fireEvent.click(button('Connected nodes'));
    expect(await screen.findByText(/None of your cars sends/)).toBeInTheDocument();
  });

  it.each([
    '#node=%3Cimg%3E&code=x',
    '#node=acme',
    `#node=../v1&code=${CODE}`,
    `?node=acme&code=${CODE}`,
  ])('asks the relay nothing for %s', async (link) => {
    open(link);
    expect(
      await screen.findByRole('heading', { name: 'This link isn’t valid' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Ask the company that gave it to you for a new one/),
    ).toBeInTheDocument();
    await waitFor(() => expect(world.reads).toHaveLength(2));
    expect(world.reads.sort()).toEqual(['identity POST', 'relay GET']);
  });
});

describe('connecting', () => {
  it('makes the grant, then the relay’s link, and publishes last', async () => {
    await connected();
    expect(world.writes).toEqual([
      // The vehicle's DID, made for this: its opening, then its genesis.
      'org host PUT network.dimo.org.vehicleControl',
      'directory POST',
      'org host PUT network.dimo.delegation',
      'relay PUT',
      'directory POST',
    ]);
    expect(world.links.get(7)).toMatchObject({ vehicleDid: car(), nodeId: 'acme' });
    expect(world.addressOf(car())).toBe(`https://${HOST}`);
    const [grant] = [...world.records.values()].filter(({ uri }) =>
      uri.includes('network.dimo.delegation'),
    );
    expect(grant.record).toMatchObject({
      assigner: PERSON,
      assignee: RELAY_DID,
      permission: [{ target: car(), action: ['dimo:telemetry.write'] }],
    });
    expect(
      screen.getByText(/2021 Ford Bronco sends its data to nodes.acme.com/),
    ).toBeInTheDocument();
    expect(mockUi.setBusy.mock.calls).toEqual([[true], [false]]);
    // Neither the code nor anything that signs is kept.
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(CODE);
  });

  it.each([
    ['the grant', 'relay PUT', 1],
    ['the link', 'directory POST', 0],
  ])(
    'the tab closed after %s leaves nothing sent and nothing public; the next visit finishes it',
    async (_, next, linkless) => {
      const view = open();
      await choose();
      // The DID exists before the grant, so hang only what comes after.
      if (next === 'directory POST') {
        const put = world.fetchImpl;
        vi.stubGlobal('fetch', (async (input, init) => {
          const answered = await put(input, init);
          if (init?.method === 'PUT' && String(input).startsWith(RELAY)) world.hang(next);
          return answered;
        }) as typeof fetch);
      } else {
        world.hang(next);
      }
      fireEvent.click(button('Start sending'));
      await waitFor(() => expect(world.grants()).toBe(1));
      await waitFor(() => expect(world.links.size).toBe(1 - linkless));
      view.unmount();
      releaseLocks();

      expect(world.addressOf(car())).toBeNull();
      expect(world.logs.get(car())).toHaveLength(1);
      world.mend();
      vi.stubGlobal('fetch', world.fetchImpl);

      open();
      await connect();
      await screen.findByRole('heading', { name: 'Connected' });
      // The same car, granted once: nothing is made twice.
      expect(world.logs.size).toBe(1);
      expect(world.writes.filter((w) => w.endsWith('delegation'))).toHaveLength(1);
      expect(world.addressOf(car())).toBe(`https://${HOST}`);
    },
  );

  it.each([
    ['not-owner', 403, 'This car belongs to another account now.'],
    ['node-full', 409, 'This node can’t take more cars right now.'],
    ['unknown-node', 404, /This link doesn’t work any more/],
    ['unavailable', 503, /relay can’t check this right now/],
    ['too-many-requests', 429, /too many changes/],
    ['bad-request', 400, 'Check your connection and try again.'],
  ])(
    'a relay that answers %s: says why, and what is so now',
    async (error, status, why) => {
      const answers = world.fetchImpl;
      vi.stubGlobal('fetch', (async (input, init) =>
        init?.method === 'PUT' && String(input).startsWith(RELAY)
          ? new Response(JSON.stringify({ error, message: 'from <the> relay' }), {
              status,
            })
          : answers(input, init)) as typeof fetch);
      open();
      await connect();
      const alert = await screen.findByRole('alert');
      expect(within(alert).getByText(why)).toBeInTheDocument();
      expect(alert).toHaveTextContent('Nothing is sent.');
      expect(alert).toHaveTextContent('The car’s public record names no node.');
      expect(alert).not.toHaveTextContent('relay>');
      expect(world.addressOf(car())).toBeNull();
      // What Sentry hears names no car, person or code.
      expect(reportOnce).toHaveBeenCalledWith(
        `Connect a node: connect failed at the link (${error})`,
        status,
      );
      vi.stubGlobal('fetch', answers);
      fireEvent.click(button('Try again'));
      expect(
        await screen.findByRole('heading', { name: 'Connected' }),
      ).toBeInTheDocument();
    },
  );

  it('waits for a grant the relay can’t see yet', async () => {
    // Only the wait between tries is skipped.
    const later = globalThis.setTimeout;
    vi.stubGlobal('setTimeout', ((run: () => void, ms?: number) =>
      later(run, ms === 2_000 ? 0 : ms)) as typeof setTimeout);
    const answers = world.fetchImpl;
    let early = 2;
    vi.stubGlobal('fetch', (async (input, init) =>
      init?.method === 'PUT' && String(input).startsWith(RELAY) && early-- > 0
        ? new Response(JSON.stringify({ error: 'no-grant' }), { status: 409 })
        : answers(input, init)) as typeof fetch);
    open();
    await connect();
    expect(await screen.findByRole('heading', { name: 'Connected' })).toBeInTheDocument();
    expect(early).toBeLessThan(0);
  });

  it('an address that wasn’t confirmed doesn’t claim that nothing is public', async () => {
    const answers = world.fetchImpl;
    vi.stubGlobal('fetch', (async (input, init) => {
      const answered = await answers(input, init);
      if (init?.method === 'PUT' && String(input).startsWith(RELAY))
        world.fail('directory POST');
      return answered;
    }) as typeof fetch);
    open();
    await connect();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The last step isn’t confirmed');
    expect(alert).not.toHaveTextContent('nothing is public');
  });

  it('sends nothing when the person closes the passkey prompt, or has to sign in first', async () => {
    mockAuth.validateSession.mockRejectedValueOnce(
      new DOMException('x', 'NotAllowedError'),
    );
    open();
    await connect();
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing is sent.');
    expect(reportOnce).not.toHaveBeenCalled();
    mockAuth.validateSession.mockResolvedValueOnce(null);
    fireEvent.click(button('Try again'));
    await waitFor(() => expect(mockUi.setBusy).toHaveBeenLastCalledWith(false));
    expect(world.writes).toEqual([]);
  });

  it('an account accounts v2 can’t serve yet', async () => {
    vi.mocked(openContext).mockRejectedValue(new CarsUnavailableError('config_missing'));
    open();
    await connect();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This doesn’t work with your account yet.',
    );
    expect(world.writes).toEqual([]);
  });

  it('a car that sends elsewhere says so before, and moves', async () => {
    await connected().then(({ unmount }) => unmount());
    open('#node=other&code=other-code-123');
    await choose();
    expect(
      screen.getByText('This car stops sending its data to nodes.acme.com.'),
    ).toBeInTheDocument();
    fireEvent.click(button('Start sending'));
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.addressOf(car())).toBe('https://nodes.other.example');
    expect(world.logs.size).toBe(1);
  });

  // Both companies have what the car sent, and stopping or moving on tells neither.
  describe('a car that was moved names every node that got its data', () => {
    const OTHER = 'nodes.other.example';
    const moved = async () => {
      await connected().then(({ unmount }) => unmount());
      open('#node=other&code=other-code-123');
      await connect();
      await screen.findByRole('heading', { name: 'Connected' });
      cleanup();
    };

    it('in its row, before stopping, and once it’s stopped', async () => {
      await moved();
      open('');
      expect(
        await screen.findByText(`What was sent to ${HOST} may still be there.`),
      ).toBeInTheDocument();
      fireEvent.click(button('Stop sending the data of 2021 Ford Bronco'));
      const dialog = screen.getByRole('alertdialog');
      expect(dialog).toHaveTextContent(
        `Data already sent stays with ${HOST} and ${OTHER} until`,
      );
      fireEvent.click(within(dialog).getByRole('button', { name: 'Stop sending' }));
      expect(
        await screen.findByText(
          `What was sent to ${HOST} and ${OTHER} may still be there.`,
        ),
      ).toBeInTheDocument();
    });

    it('when it moves on', async () => {
      await moved();
      world.hosts.third = 'nodes.third.example';
      world.codes.third = 'third-code-123';
      open('#node=third&code=third-code-123');
      await choose();
      expect(
        screen.getByText(`This car stops sending its data to ${OTHER}.`),
      ).toBeInTheDocument();
      expect(
        await screen.findByText(
          `What was sent to ${HOST} and ${OTHER} may still be there.`,
        ),
      ).toBeInTheDocument();
    });
  });

  it('a car that was only just minted, which nothing describes yet, connects as any other', async () => {
    world.vehicles.push({ tokenId: 9, definition: null } as never);
    open();
    await connect('ID 9');
    await screen.findByRole('heading', { name: 'Connected' });
    fireEvent.click(button('Connected nodes'));
    expect(await screen.findByText('Sending')).toBeInTheDocument();
    expect(screen.getByText('ID 9')).toBeInTheDocument();
  });

  it('a car that sends here already can’t be chosen; two cars never share a DID', async () => {
    await connected();
    fireEvent.click(button('Connect another car'));
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /Ford/ })).toBeDisabled(),
    );
    expect(screen.getByText('Sends its data here already')).toBeInTheDocument();
    await connect('2024 Kia EV6');
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.logs.size).toBe(2);
    expect(world.links.get(7)!.vehicleDid).not.toBe(world.links.get(8)!.vehicleDid);
  });
});

describe('which DID a vehicle gets', () => {
  const BOOK = 'dimo-login.node-cars:sub-jun';

  it('one whose DID never reached the directory is finished, not made again', async () => {
    world.fail('directory POST');
    open();
    await connect();
    await screen.findByRole('alert');
    expect(world.logs.size).toBe(0);
    world.mend();
    fireEvent.click(button('Try again'));
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.logs.size).toBe(1);
    expect(world.writes.filter((write) => write.endsWith('vehicleControl'))).toHaveLength(
      1,
    );
  });

  it('never one another vehicle uses, whatever this browser remembers', async () => {
    await connected().then(({ unmount }) => unmount());
    localStorage.setItem(BOOK, JSON.stringify({ 8: { did: car() } }));
    open();
    await connect('2024 Kia EV6');
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.links.get(8)!.vehicleDid).not.toBe(world.links.get(7)!.vehicleDid);
  });

  it('a new one after the relay says it belongs to another vehicle', async () => {
    const answers = world.fetchImpl;
    vi.stubGlobal('fetch', (async (input, init) =>
      init?.method === 'PUT' && String(input).startsWith(RELAY)
        ? new Response(JSON.stringify({ error: 'did-taken' }), { status: 409 })
        : answers(input, init)) as typeof fetch);
    open();
    await connect();
    await screen.findByRole('alert');
    vi.stubGlobal('fetch', answers);
    fireEvent.click(button('Try again'));
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.logs.size).toBe(2);
  });

  it.each([
    'not json',
    '[]',
    '{"7":{"did":"x"}}',
    '{"7":null}',
    '{"7":{"did":1,"open":{}}}',
  ])('takes nothing from a memory that makes no sense: %s', async (stored) => {
    localStorage.setItem(BOOK, stored);
    await connected();
    expect(world.logs.size).toBe(1);
  });
});

describe('Connected nodes', () => {
  const openNodes = async () => {
    await connected().then(({ unmount }) => unmount());
    world.writes.length = 0;
    vi.mocked(openContext).mockClear();
    vi.mocked(identityFor).mockClear();
    open('');
    await screen.findByText('2021 Ford Bronco');
  };
  const stop = async () => {
    fireEvent.click(button('Stop sending the data of 2021 Ford Bronco'));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(STOP);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stop sending' }));
  };

  it('lists each vehicle with its node’s hostname, and signs nothing', async () => {
    await openNodes();
    expect(screen.getByRole('heading', { name: 'Connected nodes' })).toBeInTheDocument();
    expect(screen.getByText(HOST)).toBeInTheDocument();
    expect(screen.getByText('Sending')).toBeInTheDocument();
    expect(world.writes).toEqual([]);
    expect(openContext).not.toHaveBeenCalled();
    expect(identityFor).not.toHaveBeenCalled();
  });

  it('asks first; keeping it changes nothing', async () => {
    await openNodes();
    fireEvent.click(button('Stop sending the data of 2021 Ford Bronco'));
    fireEvent.click(button('Keep sending'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(world.writes).toEqual([]);
  });

  it('stops: the link, then the address, then the grant', async () => {
    await openNodes();
    await stop();
    expect(await screen.findByText('Sending stopped')).toBeInTheDocument();
    expect(world.writes).toEqual([
      'relay DELETE',
      // Once more with the car's lock, in case a tab had made it again.
      'relay DELETE',
      'directory POST',
      'org host DELETE network.dimo.delegation',
    ]);
    expect(world.addressOf(car())).toBeNull();
    expect(
      screen.getByText('None of your cars sends its data to a node.'),
    ).toBeInTheDocument();
  });

  it('is where somebody comes back to who had to sign in to stop, also with a connect link', async () => {
    await connected().then(({ unmount }) => unmount());
    const view = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Connected nodes' }));
    await screen.findByText('2021 Ford Bronco');
    mockAuth.validateSession.mockResolvedValueOnce(null);
    await stop();
    await waitFor(() => expect(mockUi.setBusy).toHaveBeenLastCalledWith(false));
    view.unmount();
    render(<ConnectNode />);
    expect(
      await screen.findByRole('heading', { name: 'Connected nodes' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('2021 Ford Bronco')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start sending' })).toBeNull();
  });

  it('stops one while nobody knows the cars’ names', async () => {
    await connected().then(({ unmount }) => unmount());
    world.fail('identity POST');
    open('');
    const stopIt = await screen.findByRole('button', {
      name: 'Stop sending the data of ID 7',
    });
    expect(screen.getByText('Couldn’t load your cars and nodes')).toBeInTheDocument();
    // Which car is ID 7? Erasing the wrong one can't be undone.
    expect(screen.queryByRole('button', { name: /^Erase/ })).toBeNull();
    fireEvent.click(stopIt);
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Stop sending',
      }),
    );
    expect(await screen.findByText('Sending stopped')).toBeInTheDocument();
    expect(world.links.size).toBe(0);
    expect(world.addressOf(car())).toBeNull();
    world.mend();
    fireEvent.click(button('Try again'));
    expect(
      await screen.findByRole('button', { name: /^Erase the sent data of 2021 Ford/ }),
    ).toBeInTheDocument();
  });

  describe('erasing what was sent', () => {
    const ERASE = 'Erase the sent data of 2021 Ford Bronco';
    const openErase = async () => {
      fireEvent.click(await screen.findByRole('button', { name: ERASE }));
      await screen.findByRole('heading', { name: ERASE });
    };
    const confirm = async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Erase sent data' }));
      const dialog = await screen.findByRole('alertdialog');
      expect(world.writes).toEqual([]);
      expect(dialog).toHaveTextContent(`${ERASE}?`);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Erase sent data' }));
    };
    const erased = () =>
      screen.findByRole('heading', { name: 'The sent data is being erased' });
    const last = () => world.logs.get(car())!.at(-1)!;

    it('deletes the DID for good, never the vehicle, then takes the connection away', async () => {
      await openNodes();
      await openErase();
      expect(
        screen.getByText(/The car and its data stay in the DIMO app/),
      ).toBeInTheDocument();
      // Nothing to choose: a deletion that keeps the history erases nothing.
      expect(screen.queryByRole('radio')).toBeNull();
      await confirm();
      await erased();
      expect(document.body).not.toHaveTextContent(/delete/i);
      expect(last()).toMatchObject({
        type: 'plc_tombstone',
        services: { dimo_delete: { endpoint: 'hard' } },
      });
      fireEvent.click(button('Done'));
      expect(await screen.findByText('Sending stopped')).toBeInTheDocument();
      expect([world.links.size, world.grants()]).toEqual([0, 0]);
      expect(
        screen.getByText('None of your cars sends its data to a node.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: ERASE })).toBeNull();
      cleanup();
      open('');
      await screen.findByText('None of your cars sends its data to a node.');
      await world.idle();
      expect(screen.queryByRole('button', { name: ERASE })).toBeNull();
    });

    it('cancelled, it changes nothing', async () => {
      await openNodes();
      await openErase();
      fireEvent.click(button('Cancel'));
      expect(await screen.findByText('Sending')).toBeInTheDocument();
      expect(world.writes).toEqual([]);
    });

    it('one that isn’t confirmed leaves the connection as it is', async () => {
      await openNodes();
      await openErase();
      world.fail('directory POST');
      await confirm();
      expect(await screen.findByText('Erasing isn’t confirmed yet')).toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
      expect(await screen.findByText('Sending')).toBeInTheDocument();
      expect(world.links.size).toBe(1);
    });

    it('a car that isn’t this account’s keeps its connection', async () => {
      await openNodes();
      for (const key of world.records.keys()) {
        if (key.includes('vehicleControl')) world.records.delete(key);
      }
      await openErase();
      fireEvent.click(button('Erase sent data'));
      await screen.findByRole('heading', { name: 'This can’t be erased here' });
      fireEvent.click(button('Done'));
      expect(await screen.findByText('Sending')).toBeInTheDocument();
      await world.idle();
      expect(world.links.size).toBe(1);
      expect(world.writes).toEqual([]);
    });

    it('is still offered after a stop, on a later visit too', async () => {
      await openNodes();
      await stop();
      await screen.findByText('Sending stopped');
      cleanup();
      open('');
      expect(
        await screen.findByText('What was sent to nodes.acme.com may still be there.'),
      ).toBeInTheDocument();
      expect(
        screen.getByText('None of your cars sends its data to a node.'),
      ).toBeInTheDocument();
      world.writes.length = 0;
      await openErase();
      await confirm();
      await erased();
      expect(last()).toMatchObject({ services: { dimo_delete: { endpoint: 'hard' } } });
      fireEvent.click(button('Done'));
      await screen.findByText('None of your cars sends its data to a node.');
      expect(screen.queryByRole('button', { name: ERASE })).toBeNull();
      // There was no connection left to take away.
      expect(world.writes).toEqual(['directory POST']);
    });

    describe('for a car that another browser connected', () => {
      const FIND = 'Look for cars connected in another browser';
      it('finds it once the person asks, by its public record', async () => {
        await openNodes();
        await stop();
        await screen.findByText('Sending stopped');
        cleanup();
        localStorage.clear();
        // Made for something else: no node ever had anything of it.
        await addCar(world.ctx);
        vi.mocked(openContext).mockClear();
        world.writes.length = 0;
        open('');
        const find = await screen.findByRole('button', { name: FIND });
        expect(openContext).not.toHaveBeenCalled();
        fireEvent.click(find);
        const erase = await screen.findByRole('button', {
          name: /^Erase the sent data of did:/,
        });
        expect(
          screen.getByText('What was sent to nodes.acme.com may still be there.'),
        ).toBeInTheDocument();
        expect(world.writes).toEqual([]);
        fireEvent.click(erase);
        await screen.findByRole('heading', { name: /^Erase the sent data of did:/ });
        fireEvent.click(button('Erase sent data'));
        fireEvent.click(
          within(await screen.findByRole('alertdialog')).getByRole('button', {
            name: 'Erase sent data',
          }),
        );
        await erased();
        expect(last().type).toBe('plc_tombstone');
        fireEvent.click(button('Done'));
        await screen.findByText('None of your cars sends its data to a node.');
        expect(screen.queryByRole('button', { name: /^Erase/ })).toBeNull();
      });

      it('says when there’s none, and when it couldn’t look', async () => {
        await openNodes();
        // No node ever had anything of this one.
        await addCar(world.ctx);
        world.fail('org host GET network.dimo.org.vehicleControl');
        fireEvent.click(button(FIND));
        expect(
          await screen.findByText('Couldn’t load your cars and nodes'),
        ).toBeInTheDocument();
        expect(screen.queryByText(/No other car of yours/)).toBeNull();
        world.mend();
        fireEvent.click(button(FIND));
        expect(
          await screen.findByText('No other car of yours has sent data to a node.'),
        ).toBeInTheDocument();
      });

      /** Another browser's: this one has never heard of it. */
      const forgotten = async () => {
        await openNodes();
        await stop();
        await screen.findByText('Sending stopped');
        cleanup();
        localStorage.clear();
        open('');
        return screen.findByRole('button', { name: FIND });
      };
      /** Answers for the directory where `answer` gives one. */
      const directory = (answer: (path: string) => unknown) =>
        vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
          const { origin, pathname } = new URL(String(input));
          const body = origin === DIRECTORY ? answer(pathname) : undefined;
          return body === undefined
            ? world.fetchImpl(input, init)
            : new Response(JSON.stringify(body), { status: body ? 200 : 503 });
        });

      it('doesn’t say there’s none when a car’s public record can’t be read', async () => {
        const find = await forgotten();
        directory((path) => (path.endsWith('/control') ? undefined : null));
        fireEvent.click(find);
        expect(
          await screen.findByText('Couldn’t load your cars and nodes'),
        ).toBeInTheDocument();
        expect(screen.queryByText(/No other car of yours/)).toBeNull();
      });

      it('leaves out one that was sold: its data is no longer theirs to erase', async () => {
        const find = await forgotten();
        const [{ controlCommitment }] = world.logs.get(car())!;
        const sale = '2026-12-24T00:00:00Z';
        const eras = [
          { number: 0, start: null, end: sale, controlCommitment },
          { number: 1, start: sale, end: null, controlCommitment: 'the buyer’s' },
        ];
        directory((path) =>
          path.endsWith('/control')
            ? { did: car(), eras, deactivated: false, hardDeleted: false }
            : undefined,
        );
        fireEvent.click(find);
        await screen.findByText('No other car of yours has sent data to a node.');
        expect(screen.queryByRole('button', { name: /^Erase/ })).toBeNull();
      });

      it('doesn’t say that one whose record still names a node sends nothing', async () => {
        const find = await forgotten();
        await world.publish(car(), `https://${HOST}`);
        fireEvent.click(find);
        await screen.findByText('What was sent to nodes.acme.com may still be there.');
        expect(screen.queryByText('Not sending')).toBeNull();
      });

      it('the heading takes the focus when the button is gone, and only then', async () => {
        const find = await forgotten();
        find.focus();
        world.fail('org host GET network.dimo.org.vehicleControl');
        fireEvent.click(find);
        await screen.findByText('Couldn’t load your cars and nodes');
        expect(button(FIND)).toHaveFocus();
        world.mend();
        fireEvent.click(button(FIND));
        await screen.findByRole('button', { name: /^Erase the sent data of did:/ });
        expect(screen.getByRole('heading', { name: 'Connected nodes' })).toHaveFocus();
      });

      it('a passkey prompt that’s closed is no failure', async () => {
        await openNodes();
        mockAuth.validateSession.mockRejectedValue(
          Object.assign(new Error('x'), { name: 'NotAllowedError' }),
        );
        fireEvent.click(button(FIND));
        await world.idle();
        expect(await screen.findByRole('button', { name: FIND })).toBeEnabled();
        expect(screen.queryByText('Couldn’t load your cars and nodes')).toBeNull();
      });
    });

    it('isn’t offered for one that is deleted', async () => {
      await openNodes();
      world.links.get(7)!.over = { state: 'stopped', reason: 'vehicle-deleted' };
      cleanup();
      open('');
      await screen.findByText('2021 Ford Bronco');
      await world.idle();
      expect(screen.queryByRole('button', { name: ERASE })).not.toBeInTheDocument();
    });
  });

  it.each([
    [
      'the address',
      'directory POST',
      'The car’s public record, which names nodes.acme.com',
    ],
    [
      'the grant',
      'org host DELETE network.dimo.delegation',
      'Your permission for DIMO to send',
    ],
  ])(
    'deletes the link even when removing %s fails, says what is left, and finishes later',
    async (_, step, left) => {
      await openNodes();
      world.fail(step);
      await stop();
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Sending stopped, but something is left');
      expect(
        within(alert)
          .getAllByRole('listitem')
          .map((li) => li.textContent),
      ).toEqual([left]);
      expect(world.links.size).toBe(0);

      // Another visit still knows, without signing anything.
      vi.mocked(openContext).mockClear();
      open('');
      const remove = await screen.findAllByRole('button', {
        name: /Remove what’s left for/,
      });
      expect(openContext).not.toHaveBeenCalled();
      world.mend();
      fireEvent.click(remove.at(-1)!);
      await screen.findByText('Sending stopped');
      expect(world.addressOf(car())).toBeNull();
      expect(world.grants()).toBe(0);
    },
  );

  it('deletes the link even when accounts v2 can’t be reached or a passkey prompt is closed', async () => {
    await openNodes();
    mockAuth.validateSession.mockRejectedValueOnce(
      new DOMException('x', 'NotAllowedError'),
    );
    await stop();
    const alert = await screen.findByRole('alert');
    expect(world.links.size).toBe(0);
    expect(within(alert).getAllByRole('listitem')).toHaveLength(2);
    vi.mocked(openContext).mockRejectedValueOnce(new Error('accounts down'));
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(openContext).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Sending stopped')).toBeInTheDocument();
  });

  it('a relay that can’t be reached: the address and the grant go, and that stops it', async () => {
    await openNodes();
    world.fail('relay DELETE');
    await stop();
    const alert = await screen.findByRole('alert');
    expect(
      within(alert)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['DIMO’s record of the connection']);
    expect(world.addressOf(car())).toBeNull();
    expect(world.grants()).toBe(0);
  });

  it('nothing stopped is said to be nothing stopped', async () => {
    await openNodes();
    world.fail('relay DELETE');
    vi.mocked(openContext).mockRejectedValue(new Error('down'));
    await stop();
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t stop sending');
  });

  it('a link the relay had stopped already isn’t said to send, whatever else is left', async () => {
    await openNodes();
    world.links.get(7)!.over = { state: 'stopped', reason: 'owner-changed' };
    cleanup();
    open('');
    world.fail('relay DELETE');
    vi.mocked(openContext).mockRejectedValue(new Error('down'));
    fireEvent.click(
      await screen.findByRole('button', { name: /Remove what’s left for/ }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sending stopped, but something is left',
    );
  });

  it('the heading takes the focus once the car that was stopped is gone', async () => {
    await openNodes();
    button(/^Stop sending the data/).focus();
    await stop();
    await screen.findByText('Sending stopped');
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Connected nodes' })).toHaveFocus(),
    );
  });

  it('finishes a car whose address was never published, after asking again', async () => {
    await openNodes();
    // As the relay lists a tab closed after the link.
    world.logs.set(car(), world.logs.get(car())!.slice(0, 1));
    open('');
    fireEvent.click(
      (await screen.findAllByRole('button', { name: 'Finish 2021 Ford Bronco' }))[0],
    );
    expect(screen.getByText(text(PUBLIC))).toBeInTheDocument();
    expect(world.writes).toEqual([]);
    fireEvent.click(button('Start sending'));
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.addressOf(car())).toBe(`https://${HOST}`);
  });

  it.each([
    ['owner-changed', 'The car has a new owner.'],
    ['no-grant', 'DIMO no longer has your permission to send.'],
    ['vehicle-deleted', 'The car was deleted.'],
  ])('says why one stopped by itself: %s', async (reason, why) => {
    await openNodes();
    world.links.get(7)!.over = { state: 'stopped', reason };
    open('');
    expect(await screen.findByText(why)).toBeInTheDocument();
  });

  it('a node that is gone goes by the address in the car’s own document', async () => {
    await openNodes();
    delete world.hosts.acme;
    world.links.get(7)!.over = { state: 'stopped', reason: 'node-gone' };
    open('');
    expect(await screen.findByText('The node is gone.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText(HOST).length).toBeGreaterThan(1));
    fireEvent.click(screen.getAllByRole('button', { name: /Remove what’s left/ })[0]);
    await waitFor(() => expect(world.addressOf(car())).toBeNull());
  });

  it('Remove takes away the node the public record names, not the one at the relay', async () => {
    await openNodes();
    world.links.get(7)!.nodeId = 'other';
    open('');
    expect(
      await screen.findByText(
        'Nothing is sent. The car’s public record names nodes.acme.com instead.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove what’s left for 2021 Ford Bronco' }),
    );
    expect(await screen.findByText('Sending stopped')).toBeInTheDocument();
    expect(world.addressOf(car())).toBeNull();
  });

  it('an address nobody was shown stays, and is named, with a way to take it away', async () => {
    await openNodes();
    // Another tool names a node of its own between the page and the stop.
    const log = world.logs.get(car())!;
    const answers = world.fetchImpl;
    vi.stubGlobal('fetch', (async (input, init) => {
      const answered = await answers(input, init);
      if (init?.method === 'DELETE' && String(input).startsWith(RELAY)) {
        await world.publish(car(), 'https://nodes.other.example');
      }
      return answered;
    }) as typeof fetch);
    await stop();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('which names nodes.other.example');
    expect(world.logs.get(car())!.length).toBeGreaterThan(log.length);
    vi.stubGlobal('fetch', answers);
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Sending stopped')).toBeInTheDocument();
    expect(world.addressOf(car())).toBeNull();
  });

  it('a car the relay forgot is still shown while its record names a node', async () => {
    await openNodes();
    // A finished connection, and the row gone: 30 days stopped, or the buyer connected.
    world.links.clear();
    open('');
    expect(
      await screen.findByText(
        'Nothing is sent. The car’s public record still names nodes.acme.com.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getAllByRole('button', { name: /Remove what’s left/ }).at(-1)!,
    );
    await waitFor(() => expect(world.addressOf(car())).toBeNull());
  });

  it('a car that is about to send isn’t said to be stopped when nothing could be undone', async () => {
    await connected();
    // The relay hasn't seen the address yet, and takes no change right now.
    world.late.set(car(), null);
    fireEvent.click(button('Connected nodes'));
    await screen.findByText('Starting');
    world.fail('relay DELETE');
    mockAuth.validateSession.mockRejectedValue(
      Object.assign(new Error('x'), { name: 'NotAllowedError' }),
    );
    await stop();
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t stop sending');
    expect(document.body).not.toHaveTextContent('Sending stopped');

    // Without the permission it won't, whatever else is left.
    mockAuth.validateSession.mockResolvedValue(true);
    world.fail('directory POST');
    fireEvent.click(button('Try again'));
    expect(
      await screen.findByText('Sending stopped, but something is left'),
    ).toBeInTheDocument();
    expect([world.links.size, world.grants()]).toEqual([1, 0]);
  });

  it('a relay that can’t be asked: never says that it stopped', async () => {
    await openNodes();
    world.fail('relay DELETE');
    world.fail('relay GET');
    await stop();
    expect(
      await screen.findByText('We couldn’t check whether sending stopped'),
    ).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Sending stopped');
  });

  it('a directory that can’t be read: never says that nothing is left', async () => {
    await openNodes();
    world.fail('directory GET');
    await stop();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t check the car’s public record.');
    expect(alert).toHaveTextContent('Sending stopped, but something is left');
  });

  it('a session the relay no longer takes: sign in again', async () => {
    mockAuth.jwt = 'old';
    open('');
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in again' }));
    expect(mockAuth.switchAccount).toHaveBeenCalled();
  });
});

// The review's reproductions (review-p6-t11.md), and what goes with them.
describe('the browser’s Back, a reload and coming back to the tab', () => {
  // A page of its own again, on the same history entry.
  const reloaded = () => {
    cleanup();
    clearDraft();
    takeConnectLink();
    render(<ConnectNode />);
  };
  const back = async () => {
    const left = new Promise((done) =>
      window.addEventListener('popstate', done, { once: true }),
    );
    await act(async () => {
      window.history.back();
      await left;
    });
  };
  const consent = () => screen.findByRole('heading', { name: HOST });
  const list = () => screen.findByRole('heading', { name: 'Connected nodes' });

  it('Back from Connected nodes is the link’s page, also after a reload there', async () => {
    open();
    await consent();
    fireEvent.click(button('Connected nodes'));
    await list();
    reloaded();
    await list();
    await back();
    await consent();
    fireEvent.click(button('Connected nodes'));
    await list();
    // The page's own Back is the same one: it leaves nothing behind.
    const entries = window.history.length;
    fireEvent.click(button('Back'));
    await consent();
    expect(window.history.length).toBe(entries);
  });

  it('once it’s connected, a reload doesn’t ask for it again', async () => {
    await connected();
    reloaded();
    await list();
    expect(await screen.findByText('Sending')).toBeInTheDocument();
  });

  it('Back once it’s connected is the list of cars, with that one done', async () => {
    await connected();
    await back();
    await consent();
    expect(await screen.findByText('Sends its data here already')).toBeInTheDocument();
    await choose('2024 Kia EV6');
    expect(button('Start sending')).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('“Connect another car” takes the step back too: a reload shows the link’s page', async () => {
    await connected();
    fireEvent.click(button('Connect another car'));
    await consent();
    await waitFor(() => expect(window.history.state).toHaveProperty('connectLink'));
    reloaded();
    await consent();
  });

  it('Back from finishing a car is the list it was opened from', async () => {
    await connected().then(({ unmount }) => unmount());
    world.logs.set(car(), world.logs.get(car())!.slice(0, 1));
    open('');
    fireEvent.click(await screen.findByRole('button', { name: /^Finish/ }));
    await consent();
    await back();
    await list();
  });

  it('asks again when the person comes back to the tab: “Nothing sent yet” doesn’t stay', async () => {
    await connected().then(({ unmount }) => unmount());
    open('');
    await screen.findByText('Nothing sent yet');
    world.links.get(7)!.over = { lastSentAt: '2026-12-24T19:00:00Z' };
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(await screen.findByText('Last sent Dec 24, 2026')).toBeInTheDocument();
  });

  it('and by itself while nothing was sent yet, no longer', async () => {
    const later = globalThis.setTimeout;
    const again: (() => void)[] = [];
    vi.stubGlobal('setTimeout', ((run: () => void, ms?: number) =>
      ms === 25_000 ? again.push(run) : later(run, ms)) as typeof setTimeout);
    await connected().then(({ unmount }) => unmount());
    open('');
    await screen.findByText('Nothing sent yet');
    await waitFor(() => expect(again).toHaveLength(1));
    world.links.get(7)!.over = { lastSentAt: '2026-12-24T19:00:00Z' };
    await act(async () => again.splice(0).forEach((run) => run()));
    expect(await screen.findByText('Last sent Dec 24, 2026')).toBeInTheDocument();
    expect(again).toEqual([]);
  });
});

describe('Connected nodes right after connecting, before the relay saw the address', () => {
  const SOON = 'Connected. DIMO starts sending within a minute.';
  // The page waits a few seconds before it asks again; here it doesn't.
  let again: (() => void)[];
  beforeEach(() => {
    again = [];
    const later = globalThis.setTimeout;
    vi.stubGlobal('setTimeout', ((run: () => void, ms?: number) =>
      ms === 5_000 ? again.push(run) : later(run, ms)) as typeof setTimeout);
  });
  const askAgain = () => act(async () => again.splice(0).forEach((run) => run()));

  it.each([
    ['a first connection', null, LINK, HOST],
    [
      'a move',
      `https://${HOST}`,
      '#node=other&code=other-code-123',
      'nodes.other.example',
    ],
  ])('%s: says that it starts, and then that it sends', async (_, before, link, host) => {
    if (before) await connected().then(({ unmount }) => unmount());
    open(link);
    await connect();
    await screen.findByRole('heading', { name: 'Connected' });
    world.late.set(car(), before);
    fireEvent.click(button('Connected nodes'));
    expect(await screen.findByText(SOON)).toBeInTheDocument();
    expect(screen.getByText(host)).toBeInTheDocument();
    expect(screen.queryByText(/Nothing is sent|Not sending/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Finish|Remove/ })).toBeNull();
    // Undoing it asks first, as for one that sends.
    world.writes.length = 0;
    fireEvent.click(button('Stop sending the data of 2021 Ford Bronco'));
    fireEvent.click(button('Keep sending'));
    expect(world.writes).toEqual([]);

    world.late.clear();
    await askAgain();
    expect(await screen.findByText('Sending')).toBeInTheDocument();
    expect(screen.queryByText(SOON)).not.toBeInTheDocument();
    expect(again).toEqual([]);
  });

  // Everything is back right after the one that fails.
  const failOnce = (origin: string) => {
    const answers = world.fetchImpl;
    let left = 1;
    vi.stubGlobal('fetch', (async (input, init) =>
      String(input).startsWith(origin) && left-- > 0
        ? new Response('{"error":"unavailable"}', { status: 503 })
        : answers(input, init)) as typeof fetch);
  };

  it.each([
    ['relay', RELAY],
    ['identity-api', 'https://identity.example'],
    ['directory', 'https://did.example'],
  ])(
    'one failed request to the %s takes nothing back, and it asks on',
    async (_, origin) => {
      await connected();
      world.late.set(car(), null);
      fireEvent.click(button('Connected nodes'));
      await screen.findByText(SOON);
      failOnce(origin);
      await askAgain();
      await world.idle();
      expect(screen.getByText(SOON)).toBeInTheDocument();
      expect(screen.queryByText(/Couldn’t load|Not sending|couldn’t check/)).toBeNull();
      expect(screen.queryByRole('button', { name: /Finish|Remove/ })).toBeNull();
      world.late.clear();
      await waitFor(() => expect(again).toHaveLength(1));
      await askAgain();
      expect(await screen.findByText('Sending')).toBeInTheDocument();
    },
  );

  it('a session that ended while it asks again: sign in again', async () => {
    await connected();
    world.late.set(car(), null);
    fireEvent.click(button('Connected nodes'));
    await screen.findByText(SOON);
    const answers = world.fetchImpl;
    vi.stubGlobal('fetch', (async (input, init) =>
      String(input).startsWith(RELAY)
        ? new Response('{"error":"unauthorized"}', { status: 401 })
        : answers(input, init)) as typeof fetch);
    await askAgain();
    expect(await screen.findByText('Your sign-in has ended')).toBeInTheDocument();
  });

  it('“Connect another car” calls the one just connected nothing unfinished', async () => {
    await connected();
    world.late.set(car(), null);
    fireEvent.click(button('Connect another car'));
    const first = await screen.findByRole('radio', { name: /2021 Ford Bronco/ });
    await world.idle();
    expect(first).toBeInTheDocument();
    expect(screen.queryByText('Not finished')).not.toBeInTheDocument();
  });

  it('a relay that never sees it: after a minute the page says that nothing is sent', async () => {
    await connected();
    world.late.set(car(), null);
    fireEvent.click(button('Connected nodes'));
    await screen.findByText(SOON);
    for (let i = 0; i < 12; i++) {
      await waitFor(() => expect(again).toHaveLength(1));
      await askAgain();
    }
    expect(await screen.findByText(/Nothing is sent/)).toBeInTheDocument();
    expect(button(/Finish/)).toBeInTheDocument();
    expect(again).toEqual([]);
  });
});

describe('the relay’s yes comes right before the address, on every path', () => {
  /** The car as a tab closed after the link leaves it, and its Finish page open. */
  const finishing = async () => {
    await connected().then(({ unmount }) => unmount());
    world.logs.set(car(), world.logs.get(car())!.slice(0, 1));
    const view = open('');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Finish 2021 Ford Bronco' }),
    );
    world.writes.length = 0;
    return view;
  };
  const refused = async (why: string | RegExp) => {
    fireEvent.click(button('Start sending'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(why);
    expect(world.writes.filter((write) => write.startsWith('directory'))).toEqual([]);
    expect([...world.logs.keys()].map((did) => world.addressOf(did))).toEqual([null]);
    return alert;
  };

  it('R1: Finish for a car whose DID the person doesn’t control makes no other', async () => {
    await finishing();
    const other = 'did:dimo:oooooooooooooooooooooooo';
    world.links.get(7)!.vehicleDid = other;
    localStorage.clear();
    await refused(/already connected from another account or tool/);
    expect(world.logs.size).toBe(1);
    expect(world.writes).toEqual([]);
  });

  it('nor does a connect link', async () => {
    await finishing().then(({ unmount }) => unmount());
    world.links.get(7)!.vehicleDid = 'did:dimo:oooooooooooooooooooooooo';
    open();
    await choose();
    await refused(/already connected from another account or tool/);
    expect(world.writes).toEqual([]);
  });

  it('R2: Finish after another tab stopped it', async () => {
    await finishing();
    world.links.delete(7);
    await refused(/connection has changed/);
  });

  it.each([
    ['stopped at the relay', () => (world.links.get(7)!.over = { state: 'stopped' })],
    ['moved to another node', () => (world.links.get(7)!.nodeId = 'other')],
    ['sold', () => world.vehicles.splice(0, 1)],
  ])('Finish for one that was %s meanwhile', async (_, change) => {
    await finishing();
    change();
    fireEvent.click(button('Start sending'));
    await screen.findByText(/connection has changed/);
    expect(world.addressOf(car())).toBeNull();
  });

  it.each([
    ['another car', { tokenId: 8 }],
    ['another DID', { vehicleDid: 'did:dimo:oooooooooooooooooooooooo' }],
    ['another node', { nodeId: 'other' }],
    ['another relay', { relayDid: 'did:dimo:oooooooooooooooooooooooo' }],
    ['a stopped link', { state: 'stopped' }],
  ])('a relay whose yes is about %s publishes nothing', async (_, over) => {
    const answers = world.fetchImpl;
    vi.stubGlobal('fetch', (async (input, init) => {
      const answered = await answers(input, init);
      if (init?.method !== 'PUT' || !String(input).startsWith(RELAY)) return answered;
      const body = (await answered.json()) as object;
      return new Response(JSON.stringify({ ...body, ...over }), { status: 200 });
    }) as typeof fetch);
    open();
    await choose();
    fireEvent.click(button('Start sending'));
    await screen.findByRole('alert');
    expect(world.addressOf(car())).toBeNull();
  });

  it('a car that began to send elsewhere since the page was read isn’t moved unasked', async () => {
    await connected().then(({ unmount }) => unmount());
    const links = new Map(world.links);
    world.links.clear();
    open('#node=other&code=other-code-123');
    await choose();
    links.forEach((link, id) => world.links.set(id, link));
    fireEvent.click(button('Start sending'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/connection has changed/);
    // Then it says which node it leaves, and moves when asked again.
    expect(
      await screen.findByText('Sends its data to nodes.acme.com'),
    ).toBeInTheDocument();
    expect(world.addressOf(car())).toBe(`https://${HOST}`);
    fireEvent.click(button('Try again'));
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.addressOf(car())).toBe('https://nodes.other.example');
  });
});

describe('after a failure the page says what the relay and the directory say', () => {
  const during = (
    hook: (
      to: 'relay PUT' | 'directory POST' | 'directory GET' | '',
      go: () => Promise<Response>,
    ) => Promise<Response>,
  ) => {
    const answers = world.fetchImpl;
    vi.stubGlobal('fetch', (async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const to =
        method === 'PUT' && url.startsWith(RELAY)
          ? 'relay PUT'
          : url.startsWith('https://did.example')
            ? (`directory ${method}` as 'directory GET')
            : '';
      return hook(to, () => answers(input, init));
    }) as typeof fetch);
  };
  const down = () => new Response('{"error":"unavailable"}', { status: 503 });

  it('R3: a lost last answer, then a relay that can’t check', async () => {
    let lost = false;
    during(async (to, go) => {
      if (lost && to) return down();
      const answered = await go();
      if (to === 'directory POST' && world.logs.get(car())!.length === 2) {
        lost = true;
        throw new TypeError('lost');
      }
      return answered;
    });
    open();
    await connect();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The last step isn’t confirmed');
    expect(alert).toHaveTextContent('We couldn’t check the car’s public record.');
    expect(alert).not.toHaveTextContent('Nothing is sent');

    // The directory answers again, the relay's PUT doesn't: both lists say it's done.
    during(async (to, go) => (to === 'relay PUT' ? down() : go()));
    fireEvent.click(button('Try again'));
    expect(await screen.findByRole('heading', { name: 'Connected' })).toBeInTheDocument();
    expect(world.addressOf(car())).toBe(`https://${HOST}`);
  });

  it('a published address isn’t enough: a relay that paused the car is quoted', async () => {
    await connected().then(({ unmount }) => unmount());
    world.links.get(7)!.over = { state: 'waiting-address' };
    during(async (to, go) => (to === 'relay PUT' ? down() : go()));
    open();
    await connect();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Nothing is sent.');
    expect(alert).toHaveTextContent('The car’s public record names nodes.acme.com.');
  });

  it('R4: a move whose link landed; then the old address is named, and goes', async () => {
    await connected().then(({ unmount }) => unmount());
    during(async (to, go) => {
      const answered = await go();
      if (to === 'relay PUT') throw new TypeError('lost');
      return answered;
    });
    open('#node=other&code=other-code-123');
    await connect();
    const alert = await screen.findByRole('alert');
    expect(world.links.get(7)!.nodeId).toBe('other');
    expect(alert).toHaveTextContent('Nothing is sent.');
    expect(alert).toHaveTextContent('The car’s public record names nodes.acme.com.');
    vi.stubGlobal('fetch', world.fetchImpl);
    fireEvent.click(button('Connected nodes'));
    fireEvent.click(await screen.findByRole('button', { name: /Remove what’s left/ }));
    expect(await screen.findByText('Sending stopped')).toBeInTheDocument();
    expect(world.addressOf(car())).toBeNull();
    expect(world.grants()).toBe(0);
  });

  it('a relay that can’t be asked: “couldn’t check”, never “nothing is sent”', async () => {
    open();
    await choose();
    world.fail('relay GET');
    fireEvent.click(button('Start sending'));
    await screen.findByText(/We couldn’t check whether the car sends its data./);
    expect(document.body).not.toHaveTextContent('Nothing is sent');
    expect(document.body).not.toHaveTextContent('names no node');
  });

  it('published, and the relay can’t be asked again: the last step isn’t confirmed', async () => {
    during(async (to, go) => {
      const answered = await go();
      if (to === 'directory POST' && world.links.size) world.fail('relay GET');
      return answered;
    });
    open();
    await connect();
    expect(await screen.findByText('The last step isn’t confirmed')).toBeInTheDocument();
    expect(
      screen.getByText(/We couldn’t check whether the car sends its data/),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The car’s public record names nodes.acme.com.'),
    ).toBeInTheDocument();
  });

  it('connected, with the relay yet to see the address: it says soon, not now', async () => {
    during(async (to, go) => {
      const answered = await go();
      if (to === 'relay PUT') world.links.get(7)!.over = { state: 'waiting-address' };
      return answered;
    });
    open();
    await connect();
    expect(
      await screen.findByText(/is connected to nodes.acme.com. DIMO starts sending/),
    ).toBeInTheDocument();
  });
});

describe('two tabs', () => {
  const tab = (search: string) => {
    window.history.replaceState(null, '', `/connect-node${search}`);
    takeConnectLink();
    const { container, unmount } = render(<ConnectNode />);
    return { container, unmount, in: within(container) };
  };
  const start = async (view: ReturnType<typeof tab>) => {
    fireEvent.click(await view.in.findByRole('radio', { name: /Ford/ }));
    fireEvent.click(view.in.getByRole('button', { name: 'Start sending' }));
  };
  const named = () => [...world.logs.keys()].filter((did) => world.addressOf(did));

  it('R5: both connect the same car: one DID, one address, and Stop leaves none', async () => {
    const [one, two] = [tab(LINK), tab(LINK)];
    await start(one);
    await start(two);
    await one.in.findByRole('heading', { name: 'Connected' });
    await two.in.findByRole('heading', { name: 'Connected' });
    expect(world.logs.size).toBe(1);
    expect(named()).toHaveLength(1);
    one.unmount();
    two.unmount();
    open('');
    fireEvent.click(await screen.findByRole('button', { name: /Stop sending the data/ }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Stop sending',
      }),
    );
    await screen.findByText('Sending stopped');
    expect(named()).toEqual([]);
    expect(world.grants()).toBe(0);
  });

  it.each([
    ['before its last step', (step: string) => step === 'directory POST'],
    ['before the relay’s link', (step: string) => step === 'relay PUT'],
  ])('R6: stopped in one tab while the other is %s', async (_, isHeld) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let held = false;
    const answers = world.fetchImpl;
    vi.stubGlobal('fetch', (async (input, init) => {
      const url = String(input);
      const step = `${url.startsWith(RELAY) ? 'relay' : url.startsWith('https://did.example') ? 'directory' : ''} ${init?.method}`;
      if (!held && world.grants() === 1 && isHeld(step)) {
        held = true;
        await gate;
      }
      return answers(input, init);
    }) as typeof fetch);
    const one = tab(LINK);
    await start(one);
    await waitFor(() => expect(held).toBe(true));
    const two = tab('');
    fireEvent.click(await two.in.findByRole('button', { name: /Remove what’s left/ }));
    // No link at the relay any more, and the rest waits for the other tab.
    await waitFor(() => expect(world.links.size).toBe(0));
    if (isHeld('directory POST')) {
      expect(await two.in.findByText('Removing what’s left…')).toBeInTheDocument();
    }
    release();
    expect(await one.in.findByText(/stopped in the meantime/)).toBeInTheDocument();
    expect(named()).toEqual([]);
    expect(await two.in.findByText(/gets no new data/)).toBeInTheDocument();
    expect(world.links.size).toBe(0);
    expect(world.grants()).toBe(0);
  });

  it.each([
    ['answers', false],
    ['has its answer lost', true],
  ])(
    'Remove in a tab that never finishes, while the other’s PUT is under way and %s',
    async (_, lost) => {
      await connected().then(({ unmount }) => unmount());
      // The relay stopped it by itself; the address and the grant are still there.
      world.links.get(7)!.over = { state: 'stopped', reason: 'no-grant' };
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let held = false;
      const answers = world.fetchImpl;
      vi.stubGlobal('fetch', (async (input, init) => {
        const put = init?.method === 'PUT' && String(input).startsWith(RELAY);
        if (put) {
          held = true;
          await gate;
        }
        const answered = await answers(input, init);
        if (put && lost) throw new TypeError('lost');
        return answered;
      }) as typeof fetch);
      const one = tab(LINK);
      await start(one);
      await waitFor(() => expect(held).toBe(true));

      // Its passkey prompt stays open, so it never comes to the address and the grant.
      mockAuth.validateSession.mockImplementationOnce(() => new Promise(() => {}));
      const two = tab('');
      fireEvent.click(await two.in.findByRole('button', { name: /Remove what’s left/ }));
      await waitFor(() => expect(world.links.size).toBe(0));
      release();
      expect(await one.in.findByText(/stopped in the meantime/)).toBeInTheDocument();
      expect(world.links.size).toBe(0);
      expect(named()).toEqual([]);
      expect(world.grants()).toBe(0);
    },
  );

  it('stopped on another device while the address went out: it’s taken back', async () => {
    const answers = world.fetchImpl;
    vi.stubGlobal('fetch', (async (input, init) => {
      const answered = await answers(input, init);
      if (init?.method === 'POST' && world.links.size) world.links.clear();
      return answered;
    }) as typeof fetch);
    open();
    await connect();
    expect(await screen.findByText(/stopped in the meantime/)).toBeInTheDocument();
    expect(named()).toEqual([]);
  });

  it('a browser without Web Locks connects nothing, and still stops', async () => {
    await connected().then(({ unmount }) => unmount());
    const locks = Object.getOwnPropertyDescriptor(navigator, 'locks')!;
    Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined });
    try {
      world.writes.length = 0;
      const view = open('#node=other&code=other-code-123');
      await connect();
      expect(await screen.findByText(/browser is too old/)).toBeInTheDocument();
      expect(world.writes).toEqual([]);
      view.unmount();
      open('');
      fireEvent.click(await screen.findByRole('button', { name: /Stop sending/ }));
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', {
          name: 'Stop sending',
        }),
      );
      await screen.findByText('Sending stopped');
      expect(named()).toEqual([]);
    } finally {
      Object.defineProperty(navigator, 'locks', locks);
    }
  });
});

describe('one car, one DID, in another browser too', () => {
  it('one begun and never linked is taken up, not made again', async () => {
    world.hang('relay PUT');
    const view = open();
    await connect();
    await waitFor(() => expect(world.grants()).toBe(1));
    view.unmount();
    releaseLocks();
    world.mend();
    localStorage.clear();
    await connected();
    expect(world.logs.size).toBe(1);
  });

  it('nor is one made for something else: it holds no grant for the relay', async () => {
    const { did } = await addCar(world.ctx);
    await connected();
    expect(world.links.get(7)!.vehicleDid).not.toBe(did);
  });

  it('Remove never touches a car that another vehicle sends under', async () => {
    // Begun here for the Ford, and taken up in another browser for the Kia.
    world.hang('relay PUT');
    const view = open();
    await connect();
    await waitFor(() => expect(world.grants()).toBe(1));
    view.unmount();
    releaseLocks();
    world.mend();
    const here = { ...localStorage };
    localStorage.clear();
    open();
    await connect('2024 Kia EV6');
    await screen.findByRole('heading', { name: 'Connected' });
    cleanup();
    expect(world.links.get(8)!.vehicleDid).toBe(car());
    localStorage.clear();
    Object.entries(here).forEach(([key, value]) => localStorage.setItem(key, value));

    open('');
    expect(await screen.findByText('2024 Kia EV6')).toBeInTheDocument();
    await world.idle();
    expect(screen.queryByText('2021 Ford Bronco')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove what’s left/ })).toBeNull();
  });

  it('two tabs that connect two vehicles at once take up different ones', async () => {
    world.hang('relay PUT');
    const view = open();
    await connect();
    await waitFor(() => expect(world.grants()).toBe(1));
    view.unmount();
    releaseLocks();
    world.mend();
    localStorage.clear();

    const [one, two] = [open(), open()];
    for (const [tab, name] of [
      [one, /Ford/],
      [two, /Kia/],
    ] as const) {
      const page = within(tab.container);
      fireEvent.click(await page.findByRole('radio', { name }));
      fireEvent.click(page.getByRole('button', { name: 'Start sending' }));
    }
    for (const { container } of [one, two]) {
      await within(container).findByRole('heading', { name: 'Connected' });
    }
    expect(world.links.size).toBe(2);
    expect(world.links.get(7)!.vehicleDid).not.toBe(world.links.get(8)!.vehicleDid);
  });

  it('nor is one a node once had data under, though its record names none now', async () => {
    await connected().then(({ unmount }) => unmount());
    const old = car();
    open('');
    world.fail('org host DELETE network.dimo.delegation');
    fireEvent.click(await screen.findByRole('button', { name: /Stop sending the data/ }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Stop sending',
      }),
    );
    await screen.findByRole('alert');
    cleanup();
    world.mend();
    expect([world.addressOf(old), world.grants()]).toEqual([null, 1]);
    localStorage.clear();
    await connected();
    expect(world.links.get(7)!.vehicleDid).not.toBe(old);
  });

  it('Finish makes no DID for a car whose own was deleted meanwhile', async () => {
    await connected().then(({ unmount }) => unmount());
    const did = car();
    world.late.set(did, null);
    world.links.get(7)!.over = { state: 'waiting-address' };
    // The address isn't out, by the car's own record.
    world.logs.set(did, world.logs.get(did)!.slice(0, 1));
    open('');
    fireEvent.click(await screen.findByRole('button', { name: /^Finish/ }));
    await choose();
    await deleteCar(world.ctx, { car: did, mode: 'hard' });
    world.writes.length = 0;
    fireEvent.click(button('Start sending'));
    expect(await screen.findByText(/connection has changed/)).toBeInTheDocument();
    expect(world.logs.size).toBe(1);
    expect(world.writes).toEqual([]);
  });

  it('a DID this browser remembered for the car isn’t lost when another one is stopped', async () => {
    await connected().then(({ unmount }) => unmount());
    const old = car();
    // Connected again elsewhere, under another DID.
    const { did } = await addCar(world.ctx);
    world.links.get(7)!.vehicleDid = did;
    await world.publish(did, `https://${HOST}`);
    open('');
    fireEvent.click(
      await screen.findByRole('button', { name: /^Stop sending the data/ }),
    );
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Stop sending',
      }),
    );
    await screen.findByText('Sending stopped');
    expect(world.addressOf(old)).toBe(`https://${HOST}`);
    // Its own address is still public: it's shown, and once removed, forgotten.
    const remove = { name: /^Remove what’s left for did:/ };
    fireEvent.click(await screen.findByRole('button', remove));
    await waitFor(() => expect(world.addressOf(old)).toBeNull());
    await screen.findByText('Sending stopped');
    expect(localStorage.getItem(`dimo-login.node-cars:sub-jun:${old}`)).toBeNull();
    expect(screen.queryByRole('button', remove)).toBeNull();
  });

  it('one that names a node, with no link, is never taken: it’s shown, and can be removed', async () => {
    await connected().then(({ unmount }) => unmount());
    const old = car();
    world.links.clear();
    localStorage.clear();
    await connected().then(({ unmount }) => unmount());
    expect(world.logs.size).toBe(2);
    expect(world.links.get(7)!.vehicleDid).not.toBe(old);
    open('');
    fireEvent.click(
      await screen.findByRole('button', { name: /Remove what’s left for did:/ }),
    );
    await waitFor(() => expect(world.addressOf(old)).toBeNull());
    await screen.findByText('Sending stopped');
    expect(world.addressOf(world.links.get(7)!.vehicleDid)).toBe(`https://${HOST}`);
  });
});

describe('the relay wants a session of the last hour that names the DID', () => {
  it('signs in for it once the person confirmed, with their DID as the nonce', async () => {
    open();
    await choose();
    expect(world.sessions.made).toBe(0);
    fireEvent.click(button('Start sending'));
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.sessions.asked).toEqual([
      {
        clientId: 'node-relay',
        redirectUri: window.location.origin,
        smartContractAddress: mockAuth.user.smartContractAddress,
        nonce: PERSON,
      },
    ]);
    // Used again for the next car, kept nowhere but in the page.
    fireEvent.click(button('Connect another car'));
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /Ford/ })).toBeDisabled(),
    );
    await connect('2024 Kia EV6');
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.sessions.made).toBe(1);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(
      'naming',
    );
  });

  it('one the relay finds too old is renewed on the spot: the person sees nothing of it', async () => {
    world.sessions.good = 2;
    await connected();
    expect(world.sessions.made).toBe(2);
    expect(world.logs.size).toBe(1);
  });

  it('refused again, it says so, and signing in again comes back to the same car', async () => {
    world.sessions.good = 99;
    const view = open();
    await connect('2024 Kia EV6');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/wants a sign-in from the last hour/);
    expect(alert).toHaveTextContent('Nothing is sent.');
    expect(world.sessions.made).toBe(2);
    expect(world.addressOf(car())).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Sign in again' }));
    expect(mockAuth.switchAccount).toHaveBeenCalled();
    // The sign-in screens take the page's place; then it's back.
    view.unmount();
    world.writes.length = 0;
    world.sessions.good = 3;
    render(<ConnectNode />);
    expect(await screen.findByText(/You’re signed in again/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Kia/ })).toBeChecked();
    expect(screen.getByRole('heading', { name: HOST })).toBeInTheDocument();
    expect(screen.getByText(text(PUBLIC))).toBeInTheDocument();
    // The consent is theirs to give again: nothing went on by itself.
    expect(world.writes).toEqual([]);
    expect(world.sessions.made).toBe(2);
    fireEvent.click(button('Start sending'));
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.links.get(8)).toBeDefined();
    expect(world.logs.size).toBe(1);
  });

  it('sent to sign in by the wallet session: the car and Finish are kept too', async () => {
    await connected().then(({ unmount }) => unmount());
    world.logs.set(car(), world.logs.get(car())!.slice(0, 1));
    const view = open('');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Finish 2021 Ford Bronco' }),
    );
    mockAuth.validateSession.mockResolvedValueOnce(null);
    fireEvent.click(button('Start sending'));
    await waitFor(() => expect(mockUi.setBusy).toHaveBeenLastCalledWith(false));
    view.unmount();
    render(<ConnectNode />);
    expect(await screen.findByText(/You’re signed in again/)).toBeInTheDocument();
    fireEvent.click(button('Start sending'));
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.addressOf(car())).toBe(`https://${HOST}`);
  });

  it('somebody else who signs in finds nothing chosen', async () => {
    const view = open();
    await choose();
    view.unmount();
    const { subOrganizationId } = mockAuth.user;
    mockAuth.user.subOrganizationId = 'sub-other';
    try {
      render(<ConnectNode />);
      expect(await screen.findByRole('radio', { name: /Ford/ })).not.toBeChecked();
    } finally {
      mockAuth.user.subOrganizationId = subOrganizationId;
    }
  });

  it('makes nothing when that sign-in fails', async () => {
    vi.mocked(signInStepsWithSigner).mockRejectedValue(new Error('dex down'));
    open();
    await connect();
    await screen.findByRole('alert');
    expect(world.writes).toEqual([]);
  });

  it('Finish and Stop ask for none', async () => {
    await connected().then(({ unmount }) => unmount());
    world.logs.set(car(), world.logs.get(car())!.slice(0, 1));
    forgetNaming();
    open('');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Finish 2021 Ford Bronco' }),
    );
    fireEvent.click(button('Start sending'));
    await screen.findByRole('heading', { name: 'Connected' });
    expect(world.sessions.made).toBe(1);
  });
});
