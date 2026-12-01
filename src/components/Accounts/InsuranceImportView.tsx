import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeftIcon } from '@heroicons/react/24/outline';

import { useAuthContext } from '../../context/AuthContext';
import { useCanopyConnect } from '../../hooks/useCanopyConnect';
import { useT, type Text } from '../../i18n';
import { canopyExitMessage } from '../../services/canopyService';
import { Button, ErrorBox } from '../ui';

interface InsuranceImportViewProps {
  /** OEM's white-labeled Canopy link alias. */
  publicAlias: string;
  /** Developer license and OEM brand, echoed back on the pull for the backend. */
  clientId?: string | null;
  brandName?: string | null;
  /** Insurer login accepted; Canopy is now collecting policies + documents. */
  onConnected: (pullId: string) => void;
  /** Leave the import view; `errorMessage` is set when Canopy exited with an error. */
  onClose: (errorMessage?: Text) => void;
}

// Canopy Connect rendered inline in the consent screen (no modal), with our own
// Back/Done control since Canopy's close button is hidden inline. Canopy's own
// intro screen links its Terms & Privacy Policy before credentials are entered.
// The widget takes the rest of the screen's height: the popup's, or at least
// enough for Canopy's forms on a wider page. Its iframe is 100% x 100% of the
// mount, so the mount is pinned to the frame (absolute, inset 0) to give it a
// definite height either way.
export const InsuranceImportView: React.FC<InsuranceImportViewProps> = ({
  onConnected,
  onClose,
  publicAlias,
  clientId,
  brandName,
}) => {
  const t = useT();
  const { user } = useAuthContext();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [connected, setConnected] = useState(false);
  // Read by onExit, which can arrive before the render that sets `connected`.
  const connectedRef = useRef(false);
  const backRef = useRef<HTMLButtonElement>(null);

  // The button that opened this view is gone; start keyboard and screen reader
  // users here.
  useEffect(() => {
    backRef.current?.focus();
  }, []);

  const { error } = useCanopyConnect({
    publicAlias,
    container,
    pullMetaData: {
      dimo_account: user.smartContractAddress,
      client_id: clientId ?? null,
      brand: brandName ?? null,
    },
    onAuthenticationSuccess: ({ pull }) => {
      // canopy-oracle claims the pull for this account (its dimo_account tag must
      // match the JWT) and attests the documents to the account DID.
      connectedRef.current = true;
      setConnected(true);
      onConnected(pull.pull_id);
    },
    // Once the insurer accepted the login, the import's own status is what counts:
    // an error Canopy reports on exit after that isn't the import failing.
    onExit: (err) =>
      err && !connectedRef.current
        ? onClose(canopyExitMessage(err.error_code))
        : onClose(),
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Button
        ref={backRef}
        variant="ghost"
        size="sm"
        className="-ml-2 self-start pl-1.5"
        onClick={() => onClose()}
      >
        <ChevronLeftIcon className="size-4" aria-hidden="true" />
        {connected ? t('insurance.done') : t('common.back')}
      </Button>
      {error ? (
        <ErrorBox title={t('insurance.unavailable')} />
      ) : (
        <div className="relative min-h-[380px] w-full flex-1 overflow-hidden rounded-card border border-outline md:min-h-[560px]">
          <div
            ref={setContainer}
            data-testid="canopy-inline"
            className="absolute inset-0"
          />
        </div>
      )}
    </div>
  );
};

export default InsuranceImportView;
