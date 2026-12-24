/**
 * connectNodePage.ts
 *
 * login.dimo.org/connect-node, where a person sends a car's data to a node
 * (docs/flows.md). It's DIMO's own page, not an app's request: it signs in as
 * the dex client node-relay, whose sessions the relay takes and no app can get,
 * and nothing on it comes from an app. A node's owner hands out the link
 * `/connect-node#code=…&node=…`, so its two values are anyone's input, and the
 * code is a secret between that owner and the people they send it to. It stands
 * after the `#` because a browser sends no server that part of an address; what
 * is in the query is in the web host's logs.
 */
import { reloadPage } from './chunkReload';

export const CONNECT_NODE_PATH = '/connect-node';

/** The dex client this page signs in with; the relay refuses every other one's sessions. */
export const NODE_RELAY_CLIENT_ID = 'node-relay';

/** Whether this page is the connect page, by its path alone. */
export const onConnectNodePage = (): boolean =>
  window.location.pathname.replace(/\/$/, '') === CONNECT_NODE_PATH;

/** What this browser remembers of an account's cars there (nodeBook.ts): the start of each key. */
export const nodeCarsKey = (subOrganizationId: string): string =>
  `dimo-login.node-cars:${subOrganizationId}:`;

export type ConnectLink = { node: string; code: string };

// A node id as the relay takes one, and a code of the characters node-control
// makes one of (base64url).
const NODE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const CODE = /^[A-Za-z0-9_-]{8,128}$/;

const readLink = (node: unknown, code: unknown): ConnectLink | 'invalid' =>
  typeof node === 'string' &&
  typeof code === 'string' &&
  NODE.test(node) &&
  CODE.test(code)
    ? { node, code }
    : 'invalid';

let link: ConnectLink | 'invalid' | null = null;

/**
 * Takes the link's values out of the address, before anything else runs: Sentry
 * (which records page addresses), the referrer of every request the page makes,
 * and the language and OAuth code that read the address. The address is just
 * `/connect-node` from then on. This history entry's state keeps the values for
 * a reload; nothing else does. A link that isn't whole, or has its code in the
 * query, is 'invalid', and the page says to ask for a new one. Called by
 * index.tsx, before Sentry starts.
 */
export const takeConnectLink = (): void => {
  link = null;
  if (!onConnectNodePage()) return;
  const { search, hash } = window.location;
  const state: unknown = window.history.state;
  if (search || hash) {
    const query = new URLSearchParams(search);
    if (query.has('code') || query.has('node')) {
      // No link of ours. If the code is one, it's no secret any more.
      link = 'invalid';
    } else if (hash) {
      const params = new URLSearchParams(hash.slice(1));
      const [node, code] = [params.getAll('node'), params.getAll('code')];
      link =
        node.length === 1 && code.length === 1 ? readLink(node[0], code[0]) : 'invalid';
    }
    window.history.replaceState({ connectLink: link }, '', CONNECT_NODE_PATH);
  } else if (state && typeof state === 'object' && 'connectLink' in state) {
    const kept = state.connectLink as Partial<ConnectLink> | 'invalid' | null;
    if (kept) link = kept === 'invalid' ? kept : readLink(kept.node, kept.code);
  }
};

/**
 * Opens a link that is followed or pasted while this page is open. The browser
 * loads nothing then, as only the fragment changes, so the page starts over, as
 * it would for any other address. Returns how to stop.
 */
export const watchConnectLink = (): (() => void) => {
  const onChange = () => {
    if (!onConnectNodePage() || !window.location.hash) return;
    takeConnectLink();
    reloadPage();
  };
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

/** The link this page was opened with; null without one, 'invalid' for one that can't be right. */
export const connectLink = (): ConnectLink | 'invalid' | null => link;

/**
 * What of the page is on screen besides the link's: a history entry of its own,
 * so the browser's Back stays on the page and leads to what was there before. A
 * reload there is Connected nodes: the entry has no link.
 */
type Entry = 'nodes' | 'finish' | 'done';

export const pushConnectEntry = (connectEntry: Entry): void => {
  window.history.pushState({ connectEntry }, '', CONNECT_NODE_PATH);
  shown = window.history.state;
};

export const connectEntry = (): Entry | undefined =>
  (window.history.state as { connectEntry?: Entry } | null)?.connectEntry;

/** The state of the entry on screen, to stay on it. */
let shown: unknown = null;

/**
 * Follows the browser's Back and Forward, with the link of the entry they lead
 * to, if it has one. While `busy`, when something is being signed or stopped,
 * the page stays where it is. Returns how to stop.
 */
export const watchConnectEntry = (
  busy: () => boolean,
  onEntry: (link: ConnectLink | 'invalid' | null) => void,
): (() => void) => {
  shown = window.history.state;
  const onPop = () => {
    // A link that was followed here is watchConnectLink's.
    if (!onConnectNodePage() || window.location.hash) return;
    if (busy()) {
      window.history.pushState(shown, '', CONNECT_NODE_PATH);
      return;
    }
    shown = window.history.state;
    takeConnectLink();
    onEntry(link);
  };
  window.addEventListener('popstate', onPop);
  return () => window.removeEventListener('popstate', onPop);
};

/** Forgets the link, once the person went on to the connected nodes. */
export const dropConnectLink = (): void => {
  link = null;
  if (onConnectNodePage()) window.history.replaceState(null, '', CONNECT_NODE_PATH);
};
