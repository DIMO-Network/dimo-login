import { useEffect, useRef, useState } from 'react';

import type {
  CanopyAuthSuccessData,
  CanopyExitData,
  CanopyExitError,
  CanopyHandler,
} from '../models/canopy';
import { loadCanopyConnect } from '../services/canopyService';

interface UseCanopyConnectArgs {
  /** Widget alias; `null` skips loading the SDK entirely. */
  publicAlias: string | null;
  /** Element the inline widget renders into; nothing mounts until it is set. */
  container: HTMLElement | null;
  /** Opaque IDs echoed back on the pull and on every Canopy webhook. */
  pullMetaData?: Record<string, unknown>;
  onAuthenticationSuccess?: (data: CanopyAuthSuccessData) => void;
  onExit?: (err: CanopyExitError | null, data?: CanopyExitData) => void;
}

// Renders Canopy Connect inline (modal: false) inside `container`. Follows
// Canopy's React recipe: create the handler in an effect (it touches the DOM),
// keep callbacks in a ref so inline handlers don't recreate the iframe, and
// destroy on unmount — otherwise every mount (incl. StrictMode) adds an iframe.
export const useCanopyConnect = ({
  publicAlias,
  container,
  pullMetaData,
  ...callbacks
}: UseCanopyConnectArgs) => {
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  const [error, setError] = useState<Error | null>(null);
  const metaDataKey = JSON.stringify(pullMetaData ?? {});

  useEffect(() => {
    if (!publicAlias || !container) return;
    let cancelled = false;
    let handler: CanopyHandler | null = null;

    loadCanopyConnect()
      .then((sdk) => {
        if (cancelled) return;
        handler = sdk.create({
          publicAlias,
          modal: false,
          mount: container,
          // The page owns the layout (Back/Done), per Canopy's inline guidance.
          hideCloseButton: true,
          pullMetaData: JSON.parse(metaDataKey),
          onAuthenticationSuccess: (data) =>
            callbacksRef.current.onAuthenticationSuccess?.(data),
          onExit: (err, data) => callbacksRef.current.onExit?.(err, data),
        });
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err);
      });

    return () => {
      cancelled = true;
      handler?.destroy();
    };
  }, [publicAlias, container, metaDataKey]);

  return { error };
};
