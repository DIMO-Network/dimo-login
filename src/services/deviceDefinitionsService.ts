/**
 * deviceDefinitionService.ts
 *
 * This service handles all actions using the Device Definitions API
 *
 * Specific Responsibilities include: Decoding VINS, and Getting Device Definition ID's
 */

import {
  DecodeVinRequest,
  DeviceDefinition,
  DeviceDefinitionResponse,
  DeviceDefinitionSearchRequest,
  DeviceDefinitionSearchResponse,
} from '../models/deviceDefinitions';

const DEVICE_DEFINITIONS_ENDPOINT =
  process.env.REACT_APP_DEVICE_DEFINITIONS_URL ||
  'https://device-definitions-api.dev.dimo.zone';

export const getDeviceDefinitionIdFromVin = async (
  { countryCode, vin }: DecodeVinRequest,
  jwt: string,
): Promise<DeviceDefinitionResponse> => {
  try {
    // Prepare the request body
    const requestBody = JSON.stringify({
      countryCode: countryCode,
      vin: vin,
    });

    const response = await fetch(
      `${DEVICE_DEFINITIONS_ENDPOINT}/device-definitions/decode-vin`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${jwt}`,
        },
        body: requestBody,
      },
    );

    if (!response.ok) {
      const errorData = await response.json();
      return {
        success: false,
        error: errorData.message || 'Failed to decode VIN',
      };
    }

    const data = await response.json();
    return { success: true, data };
  } catch (error) {
    console.error('Error decoding VIN:', error);
    return {
      success: false,
      error: 'An error occurred while decoding VIN',
    };
  }
};

export const searchDeviceDefinition = async ({
  query,
  makeSlug,
  modelSlug,
  year,
  page = 1,
  pageSize = 10,
}: DeviceDefinitionSearchRequest): Promise<DeviceDefinitionSearchResponse> => {
  try {
    // Construct query parameters
    const queryParams = new URLSearchParams({
      query,
      ...(makeSlug && { makeSlug }),
      ...(modelSlug && { modelSlug }),
      ...(year && { year: year.toString() }),
      page: page.toString(),
      pageSize: pageSize.toString(),
    });

    const response = await fetch(
      `${DEVICE_DEFINITIONS_ENDPOINT}/device-definitions/search?${queryParams.toString()}`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      },
    );

    if (!response.ok) {
      const errorData = await response.json();
      return {
        success: false,
        error: errorData.message || 'Failed to search for device definitions',
      };
    }

    const data = await response.json();

    // Ensure we return only the first device definition from the array
    if (!data.deviceDefinitions || data.deviceDefinitions.length === 0) {
      return {
        success: false,
        error: 'No device definitions found',
      };
    }

    return { success: true, data: data.deviceDefinitions[0] };
  } catch (error) {
    console.error('Error searching device definitions:', error);
    return {
      success: false,
      error: 'An error occurred while searching for device definitions',
    };
  }
};

/** One page of a device definition search, as the v2 add-a-vehicle screen pages it. */
export interface DeviceDefinitionPage {
  definitions: DeviceDefinition[];
  page: number;
  totalPages: number;
}

/** Results per page of searchDeviceDefinitions. */
export const DEFINITION_PAGE_SIZE = 20;

/**
 * One page (from 1) of the definitions matching `query`, with the paging the
 * API reports. Throws when the search fails or is aborted.
 */
export const searchDeviceDefinitions = async (
  { query, page }: { query: string; page: number },
  signal?: AbortSignal,
): Promise<DeviceDefinitionPage> => {
  const params = new URLSearchParams({
    query,
    page: String(page),
    pageSize: String(DEFINITION_PAGE_SIZE),
  });
  const response = await fetch(
    `${DEVICE_DEFINITIONS_ENDPOINT}/device-definitions/search?${params.toString()}`,
    { signal },
  );
  if (!response.ok) {
    throw new Error(`Device definition search failed (${response.status})`);
  }
  const data = (await response.json()) as {
    deviceDefinitions?: DeviceDefinition[];
    pagination?: { page?: number; totalPages?: number };
  };
  return {
    definitions: data.deviceDefinitions ?? [],
    page: data.pagination?.page ?? page,
    totalPages: data.pagination?.totalPages ?? page,
  };
};

export function formatVehicleString(input: string) {
  return input
    .replace(/_/g, ' ') // Replace underscores with spaces
    .split(' ') // Split into words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1)) // Capitalize each word
    .join(' '); // Join back into a string
}

/**
 * "2021 Ford Bronco" from a definition id ("ford_bronco_2021"): ids are
 * make_model_year, and vehicle names put the year first (`vehicle.name`).
 */
export function vehicleNameFromDefinitionId(id: string) {
  const parts = id.split('_');
  const year =
    parts.length >= 3 && /^\d{4}$/.test(parts[parts.length - 1])
      ? parts.pop()
      : undefined;
  return formatVehicleString([year, ...parts].filter(Boolean).join(' '));
}
