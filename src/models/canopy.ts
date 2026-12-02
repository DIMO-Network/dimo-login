// Types for the Canopy Connect web SDK (https://cdn.usecanopy.com/v2/canopy-connect.js).
// There is no npm package for the web SDK, so these mirror the documented surface:
// https://docs.usecanopy.com/reference/sdk-reference-documentation

export type CanopyExitErrorCode =
  | 'NOT_AUTHENTICATED'
  | 'INTERNAL_ERROR'
  | 'PROVIDER_ERROR'
  | 'INSUFFICIENT_CREDENTIALS'
  | 'IDENTITY_VERIFICATION_OPTIONS'
  | 'IDENTITY_VERIFICATION';

export interface CanopyPullRef {
  pull_id: string;
  metadata?: Record<string, unknown> | null;
}

export interface CanopyAuthSuccessData {
  pull: CanopyPullRef;
}

export interface CanopyExitError {
  error_code: CanopyExitErrorCode;
}

export interface CanopyExitData {
  pull?: CanopyPullRef | null;
}

export interface CanopyCreateOptions {
  publicAlias: string;
  /** Default true. With false the widget renders inside `mount` instead of a modal. */
  modal?: boolean;
  /** Inline container (selector or element); the iframe fills it at 100% x 100%. */
  mount?: string | Element;
  hideCloseButton?: boolean;
  pullMetaData?: Record<string, unknown>;
  onAuthenticationSuccess?: (data: CanopyAuthSuccessData) => void;
  onExit?: (err: CanopyExitError | null, data?: CanopyExitData) => void;
}

export interface CanopyHandler {
  open: () => void;
  close: () => void;
  destroy: () => void;
}

export interface CanopyConnectSdk {
  create: (options: CanopyCreateOptions) => CanopyHandler;
}

declare global {
  interface Window {
    CanopyConnect?: CanopyConnectSdk;
  }
}
