/*
 * What the players tab shows after an action: IP lists, proxy checks,
 * alternate accounts and the list of online users.
 */
import { Fragment } from 'preact';
import { t } from 'ttag';

import useLink from '../../hooks/link.js';
import {
  CopyButton, DataRow, Flag, Notice,
} from '../ui.jsx';

const SIGNALS = [
  ['isProxy', 'Proxy'], ['isVPN', 'VPN'], ['isTOR', 'TOR'],
  ['isCrawler', 'Crawler'], ['isBot', 'Bot'],
  ['recentAbuse', 'Recent abuse'], ['isBlacklisted', 'Blacklisted'],
  ['isPrivate', 'Private IP'], ['isMobile', 'Mobile'],
  ['hasOpenPorts', 'Open ports'], ['isHostingProvider', 'Hosting'],
  ['isDataCenter', 'Data center'], ['activeVPN', 'Active VPN'],
  ['activeTOR', 'Active TOR'], ['publicAccessPoint', 'Public access point'],
  ['frequentAbuser', 'Frequent abuser'],
  ['trustedApplication', 'Trusted application'],
  ['securityScanner', 'Security scanner'], ['sharedIP', 'Shared IP'],
  ['dynamicIP', 'Dynamic IP'],
];

const EMPTY = {
  searchalts: () => t`No alternate accounts or IIDs found.`,
  checktwink: () => t`No recorded IP history found for this IID.`,
  checkIID: () => t`No recorded IP history found for this account.`,
  checkproxy: () => t`No recorded IP history found for this target.`,
};

function riskOf(score) {
  if (score === null || score === undefined
    || !Number.isFinite(Number(score))) {
    return null;
  }
  const value = Math.max(0, Math.min(100, Number(score)));
  if (value >= 85) return { value, label: t`High`, level: 'high' };
  if (value >= 60) return { value, label: t`Elevated`, level: 'elevated' };
  if (value >= 30) return { value, label: t`Moderate`, level: 'moderate' };
  return { value, label: t`Low`, level: 'low' };
}

const dash = (value) => value || '—';

function AccountLinks({ ids }) {
  const link = useLink();
  if (!ids?.length) return '—';
  const open = (id) => link('USER', {
    target: 'parent', args: { username: id },
  });
  return ids.map((id, index) => (
    <Fragment key={id}>
      {index > 0 && ', '}
      <span
        role="button"
        tabIndex={0}
        className="modallink"
        onClick={() => open(id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            open(id);
          }
        }}
      >{id}</span>
    </Fragment>
  ));
}

function EntryCard({ entry, children }) {
  return (
    <article className="mt-entry">
      <header>
        <Flag country={entry.country} />
        <span>{(entry.country || 'xx').toUpperCase()}</span>
        <CopyButton text={entry.ip} />
      </header>
      {children}
    </article>
  );
}

function RiskBar({ risk }) {
  return (
    <div
      className="mt-risk"
      role="img"
      aria-label={`${t`Fraud risk score`} ${risk.value}/100`}
    >
      <div className={risk.level} style={{ width: `${risk.value}%` }} />
    </div>
  );
}

function ProxyEntry({ entry, onWhitelist, busy }) {
  const info = entry.ipqs || {};
  const risk = riskOf(info.fraudScore ?? entry.risk);
  const signals = SIGNALS.filter(([field]) => info[field]).map(([, l]) => l);
  const place = [info.city || entry.city, info.region || entry.region]
    .filter(Boolean).join(', ');
  const asn = entry.asn || info.asn;
  const detection = (info.found || entry.hasResult)
    ? (entry.proxy ? t`Flagged` : t`No signal`)
    : (entry.source ? t`No database record` : t`No provider result`);

  return (
    <EntryCard entry={entry}>
      <DataRow label={t`Proxy detection`}>{detection}</DataRow>
      {risk && (
        <DataRow label={t`Risk`}>
          {`${risk.value}/100 · ${risk.label}`}
          <RiskBar risk={risk} />
        </DataRow>
      )}
      <DataRow label={t`Connection`}>
        {dash(entry.type || info.connectionType)}
      </DataRow>
      <DataRow label={t`Provider`}>
        {dash(entry.organization || entry.provider || info.organization
          || entry.proxyOperator)}
        {asn ? ` · AS${asn}` : ''}
        {place ? ` · ${place}` : ''}
      </DataRow>
      {!!signals.length && (
        <div className="mt-tags">
          {signals.map((signal) => <span key={signal}>{signal}</span>)}
        </div>
      )}
      <div className="mt-entry-foot">
        <strong>
          {entry.isWhitelisted ? t`Whitelisted` : t`Not whitelisted`}
        </strong>
        {entry.iid && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onWhitelist(entry)}
          >{entry.isWhitelisted ? t`Remove` : t`Whitelist`}</button>
        )}
      </div>
      <details>
        <summary>{entry.source || t`No provider result`}</summary>
        <pre>{JSON.stringify(info, null, 2)}</pre>
      </details>
    </EntryCard>
  );
}

function PlainEntry({ entry }) {
  return (
    <EntryCard entry={entry}>
      <DataRow label={t`Last seen`}>
        {entry.lastSeen ? new Date(entry.lastSeen).toLocaleString() : '—'}
      </DataRow>
      <DataRow label={t`Proxy check`}>
        {entry.proxy ? t`Flagged` : t`No signal`}
        <small>
          {[entry.proxySource, entry.proxyType,
            entry.proxyRisk !== null && entry.proxyRisk !== undefined
              ? `risk ${entry.proxyRisk}` : null]
            .filter(Boolean).join(' · ')}
        </small>
      </DataRow>
      <DataRow label={t`Network`}>
        {dash(entry.organization)}{entry.asn ? ` · AS${entry.asn}` : ''}
      </DataRow>
    </EntryCard>
  );
}

function LinkedEntry({ entry, type }) {
  return (
    <EntryCard entry={entry}>
      {type === 'checkIID'
        ? <DataRow label="IID">{dash(entry.iid)}</DataRow>
        : (
          <DataRow label={t`Alt accounts`}>
            <AccountLinks ids={entry.accountIds} />
          </DataRow>
        )}
    </EntryCard>
  );
}

function renderEntry(result, entry, props) {
  const key = `${entry.ip}-${entry.iid}`;
  switch (result.type) {
    case 'searchalts':
      return (
        <DataRow
          key={`${entry.kind}-${entry.identifier}`}
          label={entry.kind === 'account' ? t`Account` : 'IID'}
        >{entry.identifier}</DataRow>
      );
    case 'checkproxy':
      return <ProxyEntry key={key} entry={entry} {...props} />;
    case 'checktwink':
    case 'checkIID':
      return <LinkedEntry key={key} entry={entry} type={result.type} />;
    default:
      return <PlainEntry key={key} entry={entry} />;
  }
}

export function JsonResult({ result, onWhitelist, busy }) {
  const { target } = result;
  const title = target?.name || target?.iid
    || (target?.id ? `${t`Account`} #${target.id}` : t`Account`);
  const empty = !result.error && !result.entries?.length;

  return (
    <section className="mt-results">
      <h4>{title}</h4>
      {result.error && <Notice kind="warn">{result.error}</Notice>}
      {result.type === 'checkproxy' && !result.providerEnabled && (
        <Notice kind="warn">
          {t`No proxy reputation provider is enabled.`}
          {' '}
          {t`Configure IPQS or ProxyCheck to see detection results.`}
        </Notice>
      )}
      {empty && (
        <Notice kind="info">
          {(EMPTY[result.type] || (() => t`No recorded IP history found.`))()}
        </Notice>
      )}
      {result.entries?.map((entry) => renderEntry(result, entry, {
        onWhitelist, busy,
      }))}
    </section>
  );
}

export function OnlineList({ users }) {
  const link = useLink();
  if (!users.length) return <Notice kind="info">{t`Nobody is online.`}</Notice>;
  return (
    <div className="mt-table-wrap">
      <table className="modtools-flag-table">
        <thead>
          <tr><th>IID</th><th>ID</th><th>{t`Nickname`}</th></tr>
        </thead>
        <tbody>
          {users.map(({ iid, id, nickname }) => (
            <tr key={`${iid}-${id}`}>
              <td><CopyButton text={iid} /></td>
              <td>{id}</td>
              <td>
                <span
                  role="button"
                  tabIndex={0}
                  className="modallink"
                  onClick={() => link('USER', {
                    target: 'parent', args: { username: id },
                  })}
                >{nickname}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
