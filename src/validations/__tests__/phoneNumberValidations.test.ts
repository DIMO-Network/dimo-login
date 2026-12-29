import { getValidationsForState } from '..';
import type { AllParams } from '../../types';

const errorFor = () =>
  Object.values(getValidationsForState('PHONE_NUMBER'))
    .map((validate) => validate({} as AllParams))
    .find((result) => !result.isValid)?.error;

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['embedded', null],
  ['in a frame that has an opener', {}],
])('refuses the phone number page %s, before anyone signs in', (_, opener) => {
  vi.stubGlobal('top', {});
  vi.stubGlobal('opener', opener);
  expect(errorFor()).toEqual({
    title: expect.objectContaining({ key: 'phone.number_label' }),
    message: expect.objectContaining({ key: 'apps.embedded' }),
  });
});

it('lets the phone number page open in a popup or a tab', () => {
  expect(errorFor()).toBeUndefined();
  vi.stubGlobal('opener', {});
  expect(errorFor()).toBeUndefined();
});
