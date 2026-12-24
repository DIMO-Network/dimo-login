// src/models/user.ts
export interface UserObject {
  email: string;
  subOrganizationId: string;
  hasPasskey: boolean;
  smartContractAddress: `0x${string}` | null;
  walletAddress: `0x${string}` | null;
  emailVerified: boolean;
  /** The account can sign in with a texted code (/me's hasPhone); absent when it isn't known. */
  hasPhone?: boolean;
  /**
   * The credential IDs of the account's recorded passkeys (base64url), as the
   * accounts API listed them when it was looked up; absent when it sent none.
   * Kept in memory only: never written to storage.
   */
  credentialIds?: string[];
}

/** An email whose account, if it has one, isn't known yet: its code tells. */
export const unknownAccount = (email: string): UserObject => ({
  email,
  subOrganizationId: '',
  hasPasskey: false,
  walletAddress: null,
  smartContractAddress: null,
  emailVerified: false,
});
