import React, { useId, useState } from 'react';
import { captureException } from '@sentry/react';

import { useAuthContext } from '../../context/AuthContext';
import { useDevCredentials } from '../../context/DevCredentialsContext';
import { useUIManager } from '../../context/UIManagerContext';
import { useEmailRequest } from '../../hooks/useEmailRequest';
import { useInsuranceImport } from '../../hooks/useInsuranceImport';
import { useShareAccounts } from '../../hooks/useShareAccounts';
import { useFinishShareAccounts } from '../../hooks/useFinishShareAccounts';
import { useT, type Text } from '../../i18n';
import { getCanopyOracleUrl } from '../../services/canopyOracleService';
import { getCanopyPublicAlias } from '../../services/canopyService';
import { DOCUMENT_EVENT_TYPES } from '../../enums/documentEventTypes';
import { AccountManagerMandatoryParams, CloudEventAgreement } from '../../types';
import { isInvalidSessionError } from '../../utils/authUtils';
import { getDefaultExpirationDate, shareEndOf } from '../../utils/dateUtils';
import { sendErrorToParent } from '../../utils/errorUtils';
import { getRedirectHost } from '../../utils/urlHelpers';
import { EmailShareRow } from '../Shared/EmailShareRow';
import { LegalNotice } from '../Shared/LegalNotice';
import { ActionBar, Button, ErrorBox, Screen, ScreenHeader } from '../ui';
import { fileItems } from '../Vehicles/access';
import { AccessRows } from '../Vehicles/AccessRows';
import { useShareEndLabel } from '../Vehicles/AccessSummary';
import { useAppName } from '../../hooks/useAppName';
import { ImportInsurance } from './ImportInsurance';
import { InsuranceImportView } from './InsuranceImportView';

// What the account SACD grants (see accountDocumentAgreements.ts), named from
// the same event types so the screen matches what is signed.
const DRIVER_DOCUMENTS: CloudEventAgreement[] = [
  { eventType: DOCUMENT_EVENT_TYPES.driverDocuments, ids: [], tags: [] },
  { eventType: DOCUMENT_EVENT_TYPES.rawDriverDocuments, ids: [], tags: [] },
];

/**
 * Account-level consent, the no-vehicle-list sibling of VehicleManager: the
 * documents the app can see, for how long, and Allow / Cancel. Cancel reports
 * a rejection to the app and shows the cancelled screen; it never reports
 * success. When the deployment has canopy-oracle and the OEM a Canopy link, the
 * user can first import their insurance card from their insurer (Canopy Connect,
 * inline in this screen).
 */
export const AccountManager: React.FC = () => {
  const t = useT();
  const { redirectUri, utm, expirationDate, clientId, oemBrand } =
    useDevCredentials<AccountManagerMandatoryParams>();
  const { jwt } = useAuthContext();
  const appName = useAppName();
  const { setUiState, setBusy } = useUIManager();
  const shareAccounts = useShareAccounts();
  const finishShareAccounts = useFinishShareAccounts();
  const emailRequest = useEmailRequest();
  const endLabel = useShareEndLabel();
  const hintId = useId();
  const [sharing, setSharing] = useState(false);
  // undefined: no error. A string is the underlying error, shown as detail.
  const [error, setError] = useState<string | undefined>(undefined);
  const [importingInsurance, setImportingInsurance] = useState(false);
  const [exitError, setExitError] = useState<Text | null>(null);
  const insuranceImport = useInsuranceImport(jwt);
  // A Canopy exit error only stands for an attempt that never reached the import.
  const importStatus =
    exitError && insuranceImport.status.kind === 'idle'
      ? ({ kind: 'failed', message: exitError } as const)
      : insuranceImport.status;
  // Sharing mid-import would close the popup before the card is in the
  // glovebox; once the import is slow, the user can go on without it.
  const waitForImport = importStatus.kind === 'importing' && !importStatus.slow;

  // White-labeled per OEM: each brand maps to its own Canopy link. Without an
  // oracle to import from, the insurer login would lead nowhere, so it's hidden.
  const canopyAlias = getCanopyOracleUrl() ? getCanopyPublicAlias(oemBrand) : null;

  const end = shareEndOf(expirationDate ?? getDefaultExpirationDate());

  const handleShare = async () => {
    setError(undefined);
    setSharing(true);
    setBusy(true);
    try {
      await shareAccounts();
      // Approving the request approves its email item too.
      emailRequest.commit();
      finishShareAccounts();
    } catch (err) {
      // Log the real error to the console — captureException ships it to Sentry,
      // but that request is often blocked (content blockers/CORS), leaving only
      // the opaque failure. This makes the cause legible.
      // eslint-disable-next-line no-console
      console.error('Account document sharing failed:', err);
      captureException(err);
      if (!isInvalidSessionError(err)) {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setSharing(false);
      setBusy(false);
    }
  };

  const onCancel = () => {
    // Cancel must NOT report success — notify the developer of the rejection and
    // navigate to the cancelled screen (mirrors sendErrorToParent on other flows).
    sendErrorToParent('User cancelled document sharing', redirectUri, utm, setUiState);
  };

  let hint: string | undefined;
  if (sharing) hint = t('share.keep_open');
  else if (waitForImport) hint = t('insurance.allow_hint');

  const actions = (
    <ActionBar hint={hint} hintId={hintId}>
      <Button variant="secondary" onClick={onCancel} disabled={sharing}>
        {t('common.cancel')}
      </Button>
      <Button
        onClick={handleShare}
        loading={sharing}
        loadingLabel={t('share.sharing')}
        disabled={waitForImport}
        disabledReasonId={hintId}
      >
        {error !== undefined ? t('common.try_again') : t('docs.allow')}
      </Button>
    </ActionBar>
  );

  if (importingInsurance && canopyAlias) {
    return (
      <Screen className="flex-1">
        <InsuranceImportView
          publicAlias={canopyAlias}
          clientId={clientId}
          brandName={oemBrand?.name}
          // The oracle imports in the background while the user finishes in
          // Canopy and comes back here.
          onConnected={(pullId) => insuranceImport.start(pullId)}
          onClose={(errorMessage) => {
            if (errorMessage) setExitError(errorMessage);
            setImportingInsurance(false);
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen actions={actions}>
      <ScreenHeader
        title={t('docs.title', { appName })}
        host={getRedirectHost(redirectUri)}
      />
      {error !== undefined && (
        <ErrorBox title={t('docs.error.title')}>
          <span>{t('docs.error.body')}</span>
          {error && (
            <span className="text-label font-normal text-muted">
              {t('common.error_detail', { detail: error })}
            </span>
          )}
        </ErrorBox>
      )}
      <section
        className="flex flex-col gap-3 rounded-card bg-card px-4 py-3.5"
        aria-labelledby={`${hintId}-access`}
      >
        <h2 id={`${hintId}-access`} className="text-card-title text-ink">
          {t('request.about_you')}
        </h2>
        <AccessRows items={fileItems(DRIVER_DOCUMENTS, t)} />
        {emailRequest.asked && emailRequest.email && (
          <EmailShareRow
            compact
            appName={appName}
            email={emailRequest.email}
            required={emailRequest.required}
            checked={emailRequest.shared}
            onChange={emailRequest.setShared}
          />
        )}
        <p className="text-body-sm text-fg">{endLabel(end)}</p>
      </section>
      <ImportInsurance
        publicAlias={canopyAlias}
        status={importStatus}
        onStart={() => {
          setExitError(null);
          insuranceImport.reset();
          setImportingInsurance(true);
        }}
        onRetry={insuranceImport.retry}
      />
      <LegalNotice />
    </Screen>
  );
};

export default AccountManager;
