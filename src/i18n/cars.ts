import { DEFAULT_LANGUAGE } from './language';
import { i18n } from './instance';
// Sets i18next up, before anything can be added to it.
import '.';
import enCars from './locales/en.cars';

/**
 * Adds the English of the car and node screens (locales/en.cars.ts). Every file
 * that names one of those texts imports this one, so no screen can load without
 * its copy; screenCopy.test.ts checks that. English is also what shows while
 * another language loads, or when it can't.
 */
i18n.addResources(DEFAULT_LANGUAGE, 'translation', enCars);
