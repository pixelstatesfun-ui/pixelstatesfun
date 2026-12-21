/*
 * Modtools: logs tab. What moderators did in the last 48 hours with undo
 * for what can be taken back, the weekly activity of the staff and the live
 * feed of account events.
 */
import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import { t } from 'ttag';

import { useSelector } from '../../../store/react-redux/index.js';
import useInterval from '../../hooks/interval.js';
import { postModtoolsJson } from '../api.js';
import Icon from '../icons.jsx';
import {
  Card, CopyButton, Field, Fold, NotAllowed, Notice,
} from '../ui.jsx';
import { USERLVL } from '../../../core/constants.js';

const POLL_MS = 4500;
const MAX_ENTRIES = 500;

/* ------------------------------ moderator log ---------------------------- */

const TYPES = [
  'ban', 'fill', 'replace', 'image', 'rollback', 'protect', 'unprotect',
  'clean', 'undo',
];

const TYPE_LABELS = {
  ban: () => t`Ban`,
  fill: () => t`Fill`,
  replace: () => t`Replace`,
  image: () => t`Image`,
  rollback: () => t`Rollback`,
  protect: () => t`Protect`,
  unprotect: () => t`Unprotect`,
  clean: () => t`Clean`,
  undo: () => t`Undo`,
};

const who = ({ name, id }) => `${name || 'N/A'}${id ? ` #${id}` : ''}`;
const when = (ts) => new Date(ts).toLocaleString();

function ModEntry({
  entry, canvasTitle, armed, busy, onAction,
}) {
  const { area } = entry;
  const button = (mode, label) => {
    const key = `${entry.id}:${mode}`;
    return (
      <button
        type="button"
        className={armed === key ? 'mt-confirm' : ''}
        disabled={busy}
        onClick={() => onAction(entry, mode)}
      >
        {armed === key ? t`Sure?` : label}
      </button>
    );
  };

  return (
    <li className="mt-modlog-entry">
      <strong>{`${entry.type} #${entry.id.slice(1)}`}</strong>
      <span>{when(entry.ts)} · {who(entry.mod)}</span>
      {entry.kind === 'ban' ? (
        <>
          <span>
            {t`Target`}: {entry.targets.length
              ? entry.targets.map(who).join(', ') : t`IP / IID`}
          </span>
          <span>{t`Reason`}: {entry.reason || '—'}</span>
          <span>
            {t`Expires`}: {entry.expires ? when(entry.expires) : t`Permanent`}
          </span>
        </>
      ) : (
        <>
          <span>{t`Canvas`}: {canvasTitle}</span>
          <span>
            {t`Coords`}: {area.x}_{area.y}|{area.x + area.width - 1}
            _{area.y + area.height - 1}
          </span>
          {entry.pixels > 0 && <span>{t`Pixels`}: {entry.pixels}</span>}
        </>
      )}
      {(entry.canUndo || entry.canRepeat) && (
        <div className="mt-actions">
          {entry.canUndo && button('undo', t`Undo`)}
          {entry.canRepeat && button('repeat', t`Repeat`)}
        </div>
      )}
    </li>
  );
}

function ModActions() {
  const canvases = useSelector((state) => state.canvas.canvases);
  const [entries, setEntries] = useState([]);
  const [type, setType] = useState('all');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await postModtoolsJson({ modactions: 1 });
    setLoading(false);
    if (Array.isArray(data)) {
      setEntries(data);
    } else {
      setMessage({ kind: 'warn', text: data?.error || t`Request failed.` });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  /* the second tap on the same button does it, a pause disarms it */
  useEffect(() => {
    if (!armed) return undefined;
    const timer = setTimeout(() => setArmed(null), 4000);
    return () => clearTimeout(timer);
  }, [armed]);

  async function act(entry, mode) {
    const key = `${entry.id}:${mode}`;
    if (armed !== key) {
      setArmed(key);
      return;
    }
    setArmed(null);
    setBusy(true);
    const result = await postModtoolsJson({ modundo: entry.id, mode });
    setBusy(false);
    setMessage(result?.ok
      ? { kind: 'ok', text: result.message }
      : { kind: 'warn', text: result?.error || t`Request failed.` });
    load();
  }

  const shown = useMemo(() => entries.filter(
    (entry) => type === 'all' || entry.type === type,
  ), [entries, type]);

  const canvasTitle = (ident) => Object.values(canvases || {})
    .find((canvas) => canvas.ident === ident)?.title || ident;

  return (
    <Card
      title={t`Logs`}
      icon="logs"
      aside={<span className="mt-size">({shown.length})</span>}
    >
      <p className="mt-hint">{t`Last 48h only`}</p>
      <Field label={t`Action`}>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">{t`all`}</option>
          {TYPES.map((id) => (
            <option key={id} value={id}>{TYPE_LABELS[id]()}</option>
          ))}
        </select>
      </Field>
      <div className="mt-actions">
        <button type="button" disabled={loading} onClick={load}>
          <Icon name="refresh" size={16} />
          {t`Refresh`}
        </button>
      </div>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <ol className="mt-log-list mt-modlog">
        {shown.map((entry) => (
          <ModEntry
            key={entry.id}
            entry={entry}
            canvasTitle={entry.canvas ? canvasTitle(entry.canvas) : ''}
            armed={armed}
            busy={busy}
            onAction={act}
          />
        ))}
      </ol>
      {!shown.length && !loading && (
        <p className="mt-hint">{t`No log entries yet.`}</p>
      )}
    </Card>
  );
}

/* ----------------------------- staff activity ---------------------------- */

const ago = (ts) => {
  const minutes = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
};

function StaffActivity() {
  const [staff, setStaff] = useState(null);

  useEffect(() => {
    postModtoolsJson({ staffactivity: 1 }).then(
      (data) => setStaff(Array.isArray(data) ? data : []),
    );
  }, []);

  if (!staff) return <p className="mt-hint">{t`Loading...`}</p>;
  if (!staff.length) return <p className="mt-hint">{t`No activity.`}</p>;
  return (
    <ol className="mt-log-list">
      {staff.map(({
        id, name, actions, lastTs,
      }) => {
        const lastAgo = ago(lastTs);
        return (
          <li key={id}>
            <strong>{who({ name, id })}</strong>
            <span>
              {t`${actions} actions`} · {t`last: ${lastAgo} ago`}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/* -------------------------------- live feed ------------------------------ */

/* the server sends [ts, ?, type, params, uid, name], newest first */
const toEntry = ([ts,, type, params, uid, name]) => ({
  ts, type, params, uid, name,
});

const toLine = ({
  ts, type, params, uid, name,
}) => [
  new Date(ts).toLocaleString(), name || 'N/A', uid || 0, type, ...params,
].join(' ');

const entryKey = ({
  ts, uid, type, params,
}) => `${ts}-${uid}-${type}-${params.join()}`;

function LiveEvents() {
  const [entries, setEntries] = useState([]);
  const [live, setLive] = useState(true);
  const [filter, setFilter] = useState('');
  /* timestamp of the newest entry, null while a request is running */
  const lastTs = useRef(0);

  const update = useCallback(async () => {
    const since = lastTs.current;
    if (since === null) return;
    lastTs.current = null;
    const data = await postModtoolsJson({ livelog: true, lastts: since });
    lastTs.current = since;
    if (!Array.isArray(data) || !data.length) return;
    lastTs.current = data[0][0];
    setEntries((old) => data.map(toEntry).concat(old).slice(0, MAX_ENTRIES));
  }, []);

  useInterval(update, live ? POLL_MS : null);

  const shown = useMemo(() => {
    const term = filter.trim().toLowerCase();
    if (!term) return entries;
    return entries.filter(
      (entry) => toLine(entry).toLowerCase().includes(term),
    );
  }, [entries, filter]);

  return (
    <>
      <div className="mt-toolbar">
        <input
          type="search"
          value={filter}
          placeholder={t`Search Term`}
          aria-label={t`Filter`}
          onInput={(e) => setFilter(e.target.value)}
        />
        <button type="button" title={t`Refresh`} onClick={update}>
          <Icon name="refresh" size={18} />
        </button>
        <button
          type="button"
          aria-pressed={live}
          title={t`Live update`}
          onClick={() => setLive(!live)}
        >
          <Icon name={live ? 'stop' : 'play'} size={16} />
          {live ? t`Live` : t`Paused`}
        </button>
        <CopyButton text={shown.map(toLine).join('\n')} label={t`Copy`} />
      </div>
      <ol className="mt-log-list">
        {shown.map((entry) => (
          <li key={entryKey(entry)}>
            <time>{new Date(entry.ts).toLocaleString()}</time>
            <strong>{entry.name || 'N/A'}</strong>
            <span className="mt-log-uid">{entry.uid || 0}</span>
            <em>{entry.type}</em>
            <span>{entry.params.join(' ')}</span>
          </li>
        ))}
      </ol>
      {!shown.length && <p className="mt-hint">{t`No log entries yet.`}</p>}
    </>
  );
}

function LogsTab() {
  const userlvl = useSelector((state) => state.user.userlvl);
  if (userlvl < USERLVL.CHATMOD) return <NotAllowed />;

  return (
    <div className="content mt">
      <Fold title={t`Staff activity (weekly)`}><StaffActivity /></Fold>
      <ModActions />
      <Fold title={t`Account events (live)`}><LiveEvents /></Fold>
    </div>
  );
}

export default LogsTab;
