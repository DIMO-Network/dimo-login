import { render, screen } from '@testing-library/react';

import { LocalVehicle, type Vehicle } from '../../../models/vehicle';
import { VehicleRow } from '../VehicleRow';

const vehicle = (definition: unknown) =>
  new LocalVehicle({ tokenId: 42, definition } as any).normalize() as Vehicle;

describe('VehicleRow', () => {
  it('names a vehicle by year, make and model', () => {
    render(
      <VehicleRow vehicle={vehicle({ make: 'Ford', model: 'Bronco', year: 2021 })} />,
    );
    expect(screen.getByText('2021 Ford Bronco')).toBeInTheDocument();
    expect(screen.getByText('F')).toBeInTheDocument();
  });

  it('leaves out a year that nobody knows', () => {
    render(
      <VehicleRow vehicle={vehicle({ make: 'Ford', model: 'Bronco', year: null })} />,
    );
    expect(screen.getByText('Ford Bronco')).toBeInTheDocument();
  });

  // identity-api can list one like that, and it must not take the whole list with it.
  it.each([null, { id: null, make: null, model: null, year: null }])(
    'shows a vehicle that nothing describes yet by its id: %j',
    (definition) => {
      render(<VehicleRow vehicle={vehicle(definition)} />);
      expect(screen.getAllByText('ID 42')).toHaveLength(2);
      expect(screen.getByText('?')).toBeInTheDocument();
    },
  );
});
