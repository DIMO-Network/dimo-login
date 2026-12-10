import React, { useMemo, useState } from 'react';
import { captureException } from '@sentry/react';

import { useDevCredentials } from '../../context/DevCredentialsContext';
import { useAuthContext } from '../../context/AuthContext';
import { executeAdvancedTransaction } from '../../services/turnkeyService';
import { sendTxnResponseToParent } from '../../utils/txnUtils';
import { sendErrorToParent } from '../../utils/errorUtils';
import { getRedirectHost } from '../../utils/urlHelpers';
import { UiStates } from '../../enums';
import { useUIManager } from '../../context/UIManagerContext';
import { useT } from '../../i18n';
import { formatDecimal } from '../../i18n/format';
import { cn, ActionBar, Button, ErrorBox, Notice, Screen, ScreenHeader } from '../ui';
import { useAppName } from '../../hooks/useAppName';
import {
  matchMarketplaceApproval,
  type MarketplaceApproval,
} from '../../utils/marketplaceApproval';

const Detail = ({
  label,
  children,
  plain = false,
}: {
  label: string;
  children: React.ReactNode;
  /** Words, not an address or calldata. */
  plain?: boolean;
}) => (
  <div className="flex flex-col gap-1">
    <dt className="text-label text-muted">{label}</dt>
    <dd
      className={cn('text-fg', plain ? 'text-body-sm' : 'break-all font-mono text-code')}
    >
      {children}
    </dd>
  </div>
);

/**
 * The marketplace's USDC approval in words (matchMarketplaceApproval): how much
 * the shop lets DIMO Marketplace use, and who is asking, with the addresses
 * behind it. The header's origin chip names where the request comes from.
 */
const MarketplaceApprovalDetails = ({
  approval,
  appName,
  failed,
}: {
  approval: MarketplaceApproval;
  appName: string;
  failed: boolean;
}) => {
  const t = useT();
  const amount = formatDecimal(approval.display);
  return (
    <>
      <div className="flex flex-col gap-2">
        <p className="text-metric text-ink wrap-anywhere">
          {t('tx.marketplace.amount', { amount })}
        </p>
        <p className="text-body text-fg">{t('tx.marketplace.body', { amount })}</p>
      </div>
      {failed && <ErrorBox title={t('tx.error')} />}
      <dl className="flex flex-col gap-3 rounded-card bg-card px-4 py-3.5">
        <Detail label={t('tx.marketplace.requested_by')} plain>
          {appName}
        </Detail>
        <Detail label={t('tx.address')}>{approval.token}</Detail>
        <Detail label={t('tx.marketplace.operator')}>{approval.spender}</Detail>
      </dl>
    </>
  );
};

/**
 * A contract call the app wants signed, shown as is before approving, or read
 * out in words when it is the marketplace's USDC approval. Both take the same
 * Approve and reject paths.
 */
export const AdvancedTransaction: React.FC = () => {
  const t = useT();
  const { redirectUri, utm, transactionData } = useDevCredentials();
  const appName = useAppName();
  const { setUiState, setComponentData, setBusy } = useUIManager();
  const { jwt, validateSession } = useAuthContext();
  const [approving, setApproving] = useState(false);
  const [failed, setFailed] = useState(false);

  const onApprove = async () => {
    setFailed(false);
    setApproving(true);
    setBusy(true);
    try {
      const validSession = await validateSession();
      if (!validSession) return;
      const receipt = await executeAdvancedTransaction(
        transactionData!.address,
        transactionData!.abi,
        transactionData!.functionName,
        transactionData!.args,
        transactionData!.value,
      );

      //Send transaction hash to developer, and show user successful txn
      sendTxnResponseToParent(receipt, jwt!, redirectUri, (transactionHash) => {
        setComponentData({ transactionHash });
        setUiState(UiStates.TRANSACTION_SUCCESS);
      });
    } catch (e) {
      console.log(e);
      captureException(e);
      setFailed(true);
    } finally {
      setApproving(false);
      setBusy(false);
    }
  };

  const approval = useMemo(
    () => matchMarketplaceApproval(transactionData),
    [transactionData],
  );
  const host = getRedirectHost(redirectUri);

  const onReject = async () => {
    // Tells the app (message, or redirect with `error`) and closes or leaves.
    sendErrorToParent(`User Rejected the Transaction`, redirectUri, utm, setUiState);
  };

  const args = transactionData?.args ?? [];
  const actions = (
    <ActionBar>
      <Button variant="secondary" onClick={onReject} disabled={approving}>
        {approval ? t('tx.marketplace.not_now') : t('tx.reject')}
      </Button>
      <Button onClick={onApprove} loading={approving} loadingLabel={t('tx.approving')}>
        {failed ? t('common.try_again') : t('tx.approve')}
      </Button>
    </ActionBar>
  );

  if (approval) {
    return (
      <Screen actions={actions}>
        <ScreenHeader title={t('tx.marketplace.title')} host={host} />
        <MarketplaceApprovalDetails
          approval={approval}
          appName={appName}
          failed={failed}
        />
      </Screen>
    );
  }

  return (
    <Screen actions={actions}>
      <ScreenHeader title={t('tx.title')} host={host} />
      <Notice tone="warning" title={t('tx.warning_title', { appName })}>
        {t('tx.warning_body', { host: host || appName })}
      </Notice>
      {failed && <ErrorBox title={t('tx.error')} />}
      <dl className="flex flex-col gap-3 rounded-card bg-card px-4 py-3.5">
        <Detail label={t('tx.function')}>{transactionData?.functionName}</Detail>
        <Detail label={t('tx.parameters')}>
          {args.length ? (
            <ul className="list-disc pl-4">
              {args.map((arg, idx) => (
                <li key={idx}>{String(arg)}</li>
              ))}
            </ul>
          ) : (
            t('tx.none')
          )}
        </Detail>
        <Detail label={t('tx.address')}>{transactionData?.address}</Detail>
        {transactionData?.value != null && (
          <Detail label={t('tx.value')}>{transactionData.value.toString()}</Detail>
        )}
      </dl>
    </Screen>
  );
};

export default AdvancedTransaction;
