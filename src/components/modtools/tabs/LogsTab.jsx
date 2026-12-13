/*
 * Modtools: live moderation log. Polls the server every few seconds for
 * entries newer than the last one it got.
 */
import {
  useCallback, useMemo, useRef, useState,
} from 'preact/hooks';
import { t } from 'ttag';

import { useSelector } from '../../../store/react-redux/index.js';
import useInterval from '../../hooks/interval.js';
import { postModtoolsJson } from '../api.js';
import Icon from '../icons.jsx';
import { Card, CopyButton, NotAllowed } from '../ui.jsx';
import { USERLVL } from '../../../core/constants.js';

const POLL_MS = 4500;
const MAX_ENTRIES = 500;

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

function LogsTab() {
  const userlvl = useSelector((state) => state.user.userlvl);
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

  if (userlvl < USERLVL.CHATMOD) return <NotAllowed />;

  return (
    <div className="content mt">
      <Card
        title={t`Logs`}
        icon="logs"
        aside={<span className="mt-size">{shown.length}</span>}
      >
        <div className="mt-toolbar">
          <input
            type="search"
            value={filter}
            placeholder={t`Search Term`}
            aria-label={t`Filter`}
            onInput={(e) => setFilter(e.target.value)}
          />
          <button
            type="button"
            title={t`Refresh`}
            onClick={update}
          ><Icon name="refresh" size={18} /></button>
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
      </Card>
    </div>
  );
}

export default LogsTab;
