import { useCallback, useRef, useState } from 'react';
import { captureException } from '@sentry/react';

import {
  carDetailsEnabled,
  loadCarDetails,
  type CarDetails,
} from '../../../services/v2/carDetails';
import type { CarEntry } from '../../../services/v2/cars';
import type { V2User } from '../../../services/v2/accountsV2';

/**
 * The details of the person's cars, by DID, for the car screens. `refresh`
 * reads them for the finished cars of a list (nothing while details are off);
 * a car whose details can't be read keeps what it had, or none, and is shown
 * by its short DID. `remember` keeps the details just saved for a car, and
 * they win over what's read back afterwards: din writes in batches, so dq can
 * still answer with nothing, or older details, right after a save.
 */
export const useCarDetails = (user: V2User) => {
  const [details, setDetails] = useState<Record<string, CarDetails>>({});
  const saved = useRef<Record<string, CarDetails>>({});

  const refresh = useCallback(
    (cars: CarEntry[]) => {
      const finished = cars.filter((car) => car.finished).map((car) => car.did);
      if (!carDetailsEnabled() || !finished.length) return;
      loadCarDetails(user, finished).then(
        (found) => setDetails((current) => ({ ...current, ...found, ...saved.current })),
        // loadCarDetails reports each failed read itself and never rejects.
        (error: unknown) => captureException(error),
      );
    },
    [user],
  );

  const remember = useCallback((car: string, carDetails: CarDetails) => {
    saved.current = { ...saved.current, [car]: carDetails };
    setDetails((current) => ({ ...current, [car]: carDetails }));
  }, []);

  return { details, refresh, remember };
};
