/**
 * v2Abilities.ts
 *
 * What a v2 share request asks for, as the read abilities
 * a grant on the org host carries (design 4.4, 4.6). Loaded with the v2 share
 * screen only: it reaches the accounts SDK.
 */
import { READ_ABILITIES, type ReadAbility } from '@dimo-network/transactions/accounts';

import type { TranslationKey } from '../i18n';
import { createPermissionsByString } from '../services/permissionsService';
import type { PermissionKey } from '../types/permissions';
import { permissionKey } from './permissions';

/**
 * The v1 permissions a v2 grant can carry. A permission not here, commands
 * (ExecuteCommands) above all, is refused: live abilities need an approval a
 * person can't give alone. The VIN credential and live data have no read
 * ability of their own, so they're refused too.
 */
export const ABILITY_OF_PERMISSION: Partial<Record<PermissionKey, ReadAbility>> = {
  GetNonLocationHistory: 'telemetry:read',
  GetLocationHistory: 'location:precise',
  GetCurrentLocation: 'location:precise',
  GetApproximateLocation: 'location:approximate',
  GetRawData: 'raw:read',
};

const isReadAbility = (value: string): value is ReadAbility =>
  (READ_ABILITIES as readonly string[]).includes(value);

/**
 * Only a sale grants `summary:read` (sellCar, to the buyer): a share request
 * naming it is refused, so no app is ever offered it here.
 */
const SALE_ONLY: readonly ReadAbility[] = ['summary:read'];

const isRequestable = (value: string): value is ReadAbility =>
  isReadAbility(value) && !SALE_ONLY.includes(value);

/**
 * Whether a grant's abilities are a sale's summary grant's (only what a sale
 * grants): the seller's own, which a move leaves where it is.
 */
export const isSaleSummary = (abilities: readonly string[]): boolean =>
  abilities.length > 0 &&
  abilities.every((ability) => (SALE_ONLY as readonly string[]).includes(ability));

/** How each read ability is named on screen: the v1 label where one fits. */
const ABILITY_LABEL: Record<ReadAbility, TranslationKey> = {
  'telemetry:read': 'permission.GetNonLocationHistory.label',
  'location:precise': 'cars.ability.location_precise',
  'location:approximate': 'permission.GetApproximateLocation.label',
  'events:read': 'cars.ability.events',
  'documents:read': 'document.vehicle',
  'raw:read': 'permission.GetRawData.label',
  // Listed under a car the buyer of which holds it; never offered on a request.
  'summary:read': 'cars.ability.summary',
};

/** The label key of a read ability; anything else (granted elsewhere) is shown as sent. */
export const abilityLabelKey = (ability: string): TranslationKey | undefined =>
  isReadAbility(ability) ? ABILITY_LABEL[ability] : undefined;

export type RequestedAbilities = { abilities: ReadAbility[] } | { refused: string };

/** Each once, in the SDK's order. */
const inOrder = (abilities: ReadAbility[]): ReadAbility[] =>
  READ_ABILITIES.filter((ability) => abilities.includes(ability));

/**
 * The abilities a share request names: `abilities` (comma-separated) when it
 * names any, else the v1 `permissions` bits mapped by ABILITY_OF_PERMISSION.
 * The first ability or permission that can't be granted is refused by name
 * (an ability as sent, `summary:read` included, which only a sale grants; a
 * permission by its key); a request for nothing is refused with an empty name.
 */
export const abilitiesFromRequest = (params: {
  abilities?: string;
  permissions?: string;
}): RequestedAbilities => {
  const named = (params.abilities ?? '')
    .split(',')
    .map((ability) => ability.trim())
    .filter(Boolean);
  if (named.length) {
    const refused = named.find((ability) => !isRequestable(ability));
    return refused !== undefined
      ? { refused }
      : { abilities: inOrder(named as ReadAbility[]) };
  }

  const abilities: ReadAbility[] = [];
  for (const permission of createPermissionsByString(params.permissions ?? '')) {
    const key = permissionKey(permission);
    const ability = key && ABILITY_OF_PERMISSION[key];
    if (!ability) return { refused: key ?? String(permission) };
    abilities.push(ability);
  }
  return abilities.length ? { abilities: inOrder(abilities) } : { refused: '' };
};
