/**
 * connectNodePage.ts
 *
 * login.dimo.org/connect-node, where a person sends a car's data to a node
 * (docs/flows.md). It's DIMO's own page, not an app's request: it signs in as
 * the dex client node-relay, whose sessions the relay takes and no app can get,
 * and nothing on it comes from an app. A node's owner hands out the link
 * `/connect-node?code=…&node=…`, so its two values are anyone's input, and the
 * code is a secret between that owner and the people they send it to.
 */

export const CONNECT_NODE_PATH = '/connect-node';

/** The dex client this page signs in with; the relay refuses every other one's sessions. */
export const NODE_RELAY_CLIENT_ID = 'node-relay';

/** Whether this page is the connect page, by its path alone. */
export const onConnectNodePage = (): boolean =>
  window.location.pathname.replace(/\/$/, '') === CONNECT_NODE_PATH;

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
 * a reload; nothing else does. Called once, by index.tsx, before Sentry starts.
 */
export const takeConnectLink = (): void => {
  link = null;
  if (!onConnectNodePage()) return;
  const { search, hash } = window.location;
  const state: unknown = window.history.state;
  if (search || hash) {
    const params = new URLSearchParams(search);
    const [node, code] = [params.getAll('node'), params.getAll('code')];
    if (node.length || code.length) {
      link =
        node.length === 1 && code.length === 1 ? readLink(node[0], code[0]) : 'invalid';
    }
    window.history.replaceState({ connectLink: link }, '', CONNECT_NODE_PATH);
  } else if (state && typeof state === 'object' && 'connectLink' in state) {
    const kept = state.connectLink as Partial<ConnectLink> | 'invalid' | null;
    if (kept) link = kept === 'invalid' ? kept : readLink(kept.node, kept.code);
  }
};

/** The link this page was opened with; null without one, 'invalid' for one that can't be right. */
export const connectLink = (): ConnectLink | 'invalid' | null => link;

/** Forgets the link, once the person went on to the connected nodes. */
export const dropConnectLink = (): void => {
  link = null;
  if (onConnectNodePage()) window.history.replaceState(null, '', CONNECT_NODE_PATH);
};
