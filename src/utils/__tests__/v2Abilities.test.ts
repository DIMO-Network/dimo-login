import { abilitiesFromRequest, abilityLabelKey, isSaleSummary } from '../v2Abilities';

// One digit per v1 permission, in the SDK's Permission order:
// GetNonLocationHistory, ExecuteCommands, GetCurrentLocation, GetLocationHistory,
// GetVINCredential, GetLiveData, GetRawData, GetApproximateLocation.
const only = (position: number) => '0'.repeat(position - 1) + '1';

describe('abilitiesFromRequest: v1 permissions', () => {
  it.each([
    ['non-location data', only(1), ['telemetry:read']],
    ['current location', only(3), ['location:precise']],
    ['all-time location', only(4), ['location:precise']],
    ['raw data', only(7), ['raw:read']],
    ['approximate location', only(8), ['location:approximate']],
  ])('maps %s', (_, permissions, abilities) => {
    expect(abilitiesFromRequest({ permissions })).toEqual({ abilities });
  });

  it('maps several, once each, in the SDK order', () => {
    expect(abilitiesFromRequest({ permissions: '10110011' })).toEqual({
      abilities: [
        'telemetry:read',
        'location:precise',
        'location:approximate',
        'raw:read',
      ],
    });
  });

  it('refuses a command privilege', () => {
    expect(abilitiesFromRequest({ permissions: '11' })).toEqual({
      refused: 'ExecuteCommands',
    });
  });

  it.each([
    ['the VIN credential', only(5), 'GetVINCredential'],
    ['live data', only(6), 'GetLiveData'],
  ])('refuses %s, which the table does not map, naming it', (_, permissions, name) => {
    expect(abilitiesFromRequest({ permissions: `1${permissions.slice(1)}` })).toEqual({
      refused: name,
    });
  });

  it('refuses a request for nothing', () => {
    expect(abilitiesFromRequest({ permissions: '0000' })).toEqual({ refused: '' });
    expect(abilitiesFromRequest({})).toEqual({ refused: '' });
  });
});

describe('abilitiesFromRequest: v2 abilities', () => {
  it('reads a comma-separated list, trimmed and once each', () => {
    expect(
      abilitiesFromRequest({
        abilities: ' telemetry:read,documents:read , events:read,telemetry:read,',
      }),
    ).toEqual({ abilities: ['telemetry:read', 'events:read', 'documents:read'] });
  });

  it.each(['command:lock', 'stream:live', 'telemetry:write', 'Telemetry:read'])(
    'refuses %s, naming it',
    (ability) => {
      expect(abilitiesFromRequest({ abilities: `raw:read,${ability}` })).toEqual({
        refused: ability,
      });
    },
  );

  it('wins over permissions', () => {
    expect(
      abilitiesFromRequest({ abilities: 'documents:read', permissions: '11' }),
    ).toEqual({ abilities: ['documents:read'] });
  });

  it('falls back to permissions when it names nothing', () => {
    expect(abilitiesFromRequest({ abilities: ' , ', permissions: '1' })).toEqual({
      abilities: ['telemetry:read'],
    });
  });
});

describe('the sale summary ability', () => {
  // summary:read is granted only by a sale (sellCar), never on a share request.
  it('is refused on a share request, by name', () => {
    expect(abilitiesFromRequest({ abilities: 'telemetry:read,summary:read' })).toEqual({
      refused: 'summary:read',
    });
  });

  it('has a label, for the grants listed under a car', () => {
    expect(abilityLabelKey('summary:read')).toBe('cars.ability.summary');
  });
});

describe('isSaleSummary', () => {
  it('reads a grant of the summary alone as a sale’s', () => {
    expect(isSaleSummary(['summary:read'])).toBe(true);
  });

  it.each([[[]], [['telemetry:read']], [['summary:read', 'telemetry:read']]])(
    'reads %j as no sale’s',
    (abilities) => {
      expect(isSaleSummary(abilities)).toBe(false);
    },
  );
});
