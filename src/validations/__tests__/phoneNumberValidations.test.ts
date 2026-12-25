/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
let mockEmbedded = false;
vi.mock('../../utils/isEmbed', () => ({ isEmbed: () => mockEmbedded }));

import { getValidationsForState } from '..';
import type { AllParams } from '../../types';

const errorFor = () =>
  Object.values(getValidationsForState('PHONE_NUMBER'))
    .map((validate) => validate({} as AllParams))
    .find((result) => !result.isValid)?.error;

beforeEach(() => {
  mockEmbedded = false;
});

it('refuses the phone number page embedded, before anyone signs in', () => {
  mockEmbedded = true;
  expect(errorFor()).toEqual({
    title: expect.objectContaining({ key: 'phone.number_label' }),
    message: expect.objectContaining({ key: 'apps.embedded' }),
  });
});

it('lets the phone number page open in a popup or a tab', () => {
  expect(errorFor()).toBeUndefined();
});
