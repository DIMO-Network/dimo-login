// src/types/resultTypes.ts

import { UserObject } from './user';

type SubmitChallengeResponse = {
  access_token: string;
};

type SubmitCodeExchangeResponse = {
  access_token: string;
};

type GenerateChallengeResponse = {
  challenge: string;
  state: string;
};

export type PasskeyCreationResult = [attestation: any, challenge: string];

// Generalized Result Type
export type Result<T> = { success: true; data: T } | { success: false; error: string };

// Specific Result Types
export type UserResult = Result<{ user: UserObject }>;
export type SimpleDataResult<T = null> = Result<T>;
export type GenerateChallengeResult = Result<GenerateChallengeResponse>;
export type SubmitChallengeResult = Result<SubmitChallengeResponse>;
export type SubmitCodeExchangeResult = Result<SubmitCodeExchangeResponse>;
