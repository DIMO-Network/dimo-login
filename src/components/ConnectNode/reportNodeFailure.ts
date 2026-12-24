import { VehicleConnectError } from '@dimo-network/transactions/accounts';

import { RelayError } from '../../services/v2/nodeRelay';
import { reportOnce } from '../../utils/reportOnce';

/**
 * Tells Sentry that a step of /connect-node failed, by name only: which step,
 * the relay's code and status. Never the error itself, whose text can hold a
 * car's DID, a token id or an address, which mustn't be kept beside a person.
 */
export const reportNodeFailure = (
  doing: 'load' | 'node' | 'connect' | 'stop' | 'find',
  error: unknown,
): void => {
  const step = error instanceof VehicleConnectError ? ` at the ${error.step}` : '';
  const cause = error instanceof VehicleConnectError ? error.cause : error;
  const relay = cause instanceof RelayError ? cause : undefined;
  reportOnce(
    `Connect a node: ${doing} failed${step}${relay ? ` (${relay.code})` : ''}`,
    relay?.status,
  );
};
