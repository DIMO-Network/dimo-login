/**
 * The car changes' English copy (moving, selling and receiving a car), added
 * to the English table when a module that shows it loads: it stays off the
 * first screen (locales/enCars.ts). Imported for this effect by each car
 * screen that uses those keys; adding it again changes nothing.
 */
import { addEnglishCopy } from '../../../i18n';
import enCars from '../../../i18n/locales/enCars';

addEnglishCopy(enCars);
