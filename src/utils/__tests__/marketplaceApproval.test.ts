import { maxUint256 } from 'viem';

import {
  marketplaceConfig,
  matchMarketplaceApproval,
  POLYGON_USDC,
} from '../marketplaceApproval';

const OPERATOR = '0xA11ce0000000000000000000000000000000ba5E';
const OTHER_OPERATOR = '0xB0b000000000000000000000000000000000CAFE';
const STRANGER = '0x6666666666666666666666666666666666666666';
// Circle's USDC on Polygon Amoy, as a dev build would configure it.
const AMOY_USDC = '0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582';
// Bridged USDC.e on Polygon: a USDC, but not the one the marketplace uses.
const USDC_E = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174';

// The ABI fragments an app sends, as JSON.
const APPROVE_ABI = [
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
];
const TRANSFER_ABI = [
  {
    type: 'function',
    name: 'transfer',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
];

/** The shop app's request: approve(operator, 25 USDC) on Polygon native USDC. */
const approval = (overrides: Record<string, unknown> = {}) => ({
  address: POLYGON_USDC,
  abi: APPROVE_ABI,
  functionName: 'approve',
  args: [OPERATOR, '25000000'],
  value: '',
  ...overrides,
});

const saved = { ...process.env };
beforeEach(() => {
  process.env.REACT_APP_ENVIRONMENT = 'prod';
  process.env.REACT_APP_MARKETPLACE_OPERATORS = `${OTHER_OPERATOR}, ${OPERATOR}`;
  delete process.env.REACT_APP_MARKETPLACE_TESTNET_USDC;
});
afterEach(() => {
  process.env = { ...saved };
});

describe('matchMarketplaceApproval', () => {
  it('reads approve(operator, 25 USDC) on Polygon native USDC', () => {
    expect(matchMarketplaceApproval(approval())).toEqual({
      token: POLYGON_USDC,
      spender: OPERATOR,
      amount: 25_000_000n,
      display: '25',
    });
  });

  it('decodes the amount with USDC’s 6 decimals', () => {
    expect(
      matchMarketplaceApproval(approval({ args: [OPERATOR, '1234500000'] })),
    ).toMatchObject({ amount: 1_234_500_000n, display: '1234.5' });
    expect(matchMarketplaceApproval(approval({ args: [OPERATOR, '1'] }))).toMatchObject({
      display: '0.000001',
    });
  });

  it('takes the request however the app spelled it', () => {
    // Popup mode can post bigints; addresses in any case; no value at all.
    const { value, ...noValue } = approval({
      address: POLYGON_USDC.toLowerCase(),
      args: [OPERATOR.toLowerCase(), 25_000_000n],
    });
    expect(matchMarketplaceApproval(noValue)).toMatchObject({
      token: POLYGON_USDC,
      spender: OPERATOR,
      amount: 25_000_000n,
    });
    expect(matchMarketplaceApproval(approval({ value: '0' }))).not.toBeNull();
  });

  it('takes the request as the redirect URL carries it (JSON, amounts as strings)', () => {
    const fromUrl = JSON.parse(
      decodeURIComponent(encodeURIComponent(JSON.stringify(approval()))),
    );
    expect(matchMarketplaceApproval(fromUrl)).not.toBeNull();
  });

  it('takes up to 100,000 USDC', () => {
    expect(
      matchMarketplaceApproval(approval({ args: [OPERATOR, '100000000000'] })),
    ).toMatchObject({ amount: 100_000_000_000n });
  });

  describe('falls back to the generic screen', () => {
    it('for another token', () => {
      expect(matchMarketplaceApproval(approval({ address: USDC_E }))).toBeNull();
      expect(matchMarketplaceApproval(approval({ address: AMOY_USDC }))).toBeNull();
    });

    it('for a spender that isn’t a marketplace operator', () => {
      expect(
        matchMarketplaceApproval(approval({ args: [STRANGER, '25000000'] })),
      ).toBeNull();
    });

    it('for any spender while no operator is configured (the default)', () => {
      delete process.env.REACT_APP_MARKETPLACE_OPERATORS;
      expect(matchMarketplaceApproval(approval())).toBeNull();
      process.env.REACT_APP_MARKETPLACE_OPERATORS = '';
      expect(matchMarketplaceApproval(approval())).toBeNull();
    });

    it('for two calls, or a list of one', () => {
      expect(matchMarketplaceApproval([approval(), approval()])).toBeNull();
      expect(matchMarketplaceApproval([approval()])).toBeNull();
    });

    it('for another function', () => {
      expect(
        matchMarketplaceApproval(
          approval({ abi: TRANSFER_ABI, functionName: 'transfer' }),
        ),
      ).toBeNull();
    });

    it('for an ABI that calls something else approve', () => {
      // approve(uint256,address) has another selector: USDC would not run approve.
      const swapped = [
        {
          ...APPROVE_ABI[0],
          inputs: [
            { name: 'amount', type: 'uint256' },
            { name: 'spender', type: 'address' },
          ],
        },
      ];
      expect(
        matchMarketplaceApproval(
          approval({ abi: swapped, args: ['25000000', OPERATOR] }),
        ),
      ).toBeNull();
      // A third argument changes the selector too.
      const extra = [
        {
          ...APPROVE_ABI[0],
          inputs: [...APPROVE_ABI[0].inputs, { name: 'memo', type: 'bytes' }],
        },
      ];
      expect(
        matchMarketplaceApproval(
          approval({ abi: extra, args: [OPERATOR, '25000000', '0x'] }),
        ),
      ).toBeNull();
    });

    it('for an unlimited approval', () => {
      expect(
        matchMarketplaceApproval(approval({ args: [OPERATOR, maxUint256.toString()] })),
      ).toBeNull();
      expect(
        matchMarketplaceApproval(approval({ args: [OPERATOR, maxUint256] })),
      ).toBeNull();
    });

    it('for more than 100,000 USDC', () => {
      expect(
        matchMarketplaceApproval(approval({ args: [OPERATOR, '100000000001'] })),
      ).toBeNull();
    });

    it('for a zero approval, which takes an allowance away', () => {
      expect(matchMarketplaceApproval(approval({ args: [OPERATOR, '0'] }))).toBeNull();
    });

    it('for a call that sends POL with it', () => {
      expect(matchMarketplaceApproval(approval({ value: '1' }))).toBeNull();
      expect(matchMarketplaceApproval(approval({ value: 1n }))).toBeNull();
    });

    it.each([
      ['nothing', undefined],
      ['null', null],
      ['a string', 'approve'],
      ['no abi', approval({ abi: undefined })],
      ['no args', approval({ args: undefined })],
      ['one arg', approval({ args: [OPERATOR] })],
      ['a bad spender', approval({ args: ['0x1234', '25000000'] })],
      ['a bad amount', approval({ args: [OPERATOR, '25.5'] })],
      ['a bad token address', approval({ address: 'usdc' })],
      // The wallet refuses both when it signs: read out, they'd fail on Approve.
      ['a token address with spaces', approval({ address: ` ${POLYGON_USDC} ` })],
      [
        'a token address with a wrong checksum',
        approval({ address: '0x3C499c542cEF5E3811e1192ce70d8cC03d5c3359' }),
      ],
      ['a bad value', approval({ value: 'lots' })],
    ])('for a malformed request (%s)', (_, request) => {
      expect(matchMarketplaceApproval(request)).toBeNull();
    });
  });
});

describe('marketplaceConfig', () => {
  it('uses Polygon native USDC in prod and ignores the testnet setting', () => {
    process.env.REACT_APP_MARKETPLACE_TESTNET_USDC = AMOY_USDC;
    expect(marketplaceConfig()).toEqual({
      usdc: POLYGON_USDC,
      operators: [OTHER_OPERATOR, OPERATOR],
    });
    expect(matchMarketplaceApproval(approval({ address: AMOY_USDC }))).toBeNull();
  });

  it.each(['dev', 'development'])(
    'uses the testnet USDC from env on a dev build (%s), never the mainnet one',
    (environment) => {
      if (environment === undefined) delete process.env.REACT_APP_ENVIRONMENT;
      else process.env.REACT_APP_ENVIRONMENT = environment;
      process.env.REACT_APP_MARKETPLACE_TESTNET_USDC = ` ${AMOY_USDC.toLowerCase()} `;

      expect(marketplaceConfig().usdc).toBe(AMOY_USDC);
      expect(matchMarketplaceApproval(approval({ address: AMOY_USDC }))).toMatchObject({
        token: AMOY_USDC,
        amount: 25_000_000n,
      });
      // Amoy is another chain: the mainnet address there is not USDC.
      expect(matchMarketplaceApproval(approval())).toBeNull();
    },
  );

  // Where the two signers disagree on the chain, nothing is read out: accounts
  // v2 sends anything but prod on Amoy, the wallet signer (its fallback) sends
  // anything but dev and development on Polygon.
  it.each(['local', undefined, 'production', 'prod_test', 'staging'])(
    'matches nothing where the chain isn’t settled (%s)',
    (environment) => {
      if (environment === undefined) delete process.env.REACT_APP_ENVIRONMENT;
      else process.env.REACT_APP_ENVIRONMENT = environment;
      process.env.REACT_APP_MARKETPLACE_TESTNET_USDC = AMOY_USDC;

      expect(marketplaceConfig().usdc).toBeNull();
      expect(matchMarketplaceApproval(approval({ address: AMOY_USDC }))).toBeNull();
      expect(matchMarketplaceApproval(approval())).toBeNull();
    },
  );

  it('matches nothing outside prod until the testnet USDC is set', () => {
    process.env.REACT_APP_ENVIRONMENT = 'dev';
    expect(marketplaceConfig().usdc).toBeNull();
    expect(matchMarketplaceApproval(approval())).toBeNull();
  });

  it('drops operators that aren’t addresses', () => {
    process.env.REACT_APP_MARKETPLACE_OPERATORS = ` ,nope,${OPERATOR.toLowerCase()},0x12 `;
    expect(marketplaceConfig().operators).toEqual([OPERATOR]);
  });

  it('drops an operator whose checksum is wrong, a likely typo', () => {
    // OPERATOR with one letter's case flipped: not its checksum.
    process.env.REACT_APP_MARKETPLACE_OPERATORS = `0xa11ce0000000000000000000000000000000ba5E,${OTHER_OPERATOR}`;
    expect(marketplaceConfig().operators).toEqual([OTHER_OPERATOR]);
  });

  it('ignores a testnet USDC that isn’t an address', () => {
    process.env.REACT_APP_ENVIRONMENT = 'dev';
    process.env.REACT_APP_MARKETPLACE_TESTNET_USDC = 'usdc';
    expect(marketplaceConfig().usdc).toBeNull();
  });
});
