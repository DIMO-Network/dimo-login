import { ValidationFunction } from '../hooks/useErrorHandler';
import { message } from '../i18n';
import { isEmbed } from '../utils/isEmbed';

/**
 * The phone number page changes how the account signs in, and a page around it
 * could draw over it, so it only opens in its own window: a popup or a tab.
 * Refused before anyone signs in.
 */
const notEmbedded: ValidationFunction = () =>
  isEmbed()
    ? {
        isValid: false,
        error: {
          title: message('phone.number_label'),
          message: message('apps.embedded'),
        },
      }
    : { isValid: true };

export const phoneNumberValidations = { notEmbedded };
