/*
 * Watch: who placed what where. Works on the work area, or, without an
 * area, on the last pixels of one IID.
 */
import { useState } from 'preact/hooks';
import { t } from 'ttag';

import { Field, Notice } from '../ui.jsx';
import { postModtoolsJson } from '../api.js';
import WatchTable from './WatchTable.jsx';
import { parseInterval } from '../../../core/utils.js';
import { USERLVL } from '../../../core/constants.js';

/* survives switching tabs */
const prefs = { interval: '15m', iid: '' };

function isTable(ret) {
  return Array.isArray(ret?.columns) && Array.isArray(ret.types)
    && Array.isArray(ret.rows)
    && ret.columns.length === ret.types.length
    && ret.rows.every((row) => Array.isArray(row)
      && row.length === ret.columns.length);
}

function WatchPanel({ ctx }) {
  const { area, canvasId, canvases } = ctx;
  const [interval, setInterval] = useState(prefs.interval);
  const [iid, setIid] = useState(prefs.iid);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('');
  const [table, setTable] = useState(null);

  async function submit(watchaction) {
    const time = parseInterval(interval);
    if (!time) {
      setInfo(t`Interval is invalid`);
      return;
    }
    setBusy(true);
    const ret = await postModtoolsJson({
      watchaction,
      canvasid: canvasId,
      ulcoor: area.valid ? area.tl : '',
      brcoor: area.valid ? area.br : '',
      time: Date.now() - time,
      iid,
    });
    setBusy(false);
    if (isTable(ret)) {
      setInfo(typeof ret.info === 'string' ? ret.info : '');
      setTable({ ...ret, ts: Date.now() });
      return;
    }
    setTable(null);
    setInfo(
      (typeof ret?.info === 'string' && ret.info)
      || (typeof ret?.error === 'string' && ret.error)
      || t`Watcher returned an invalid response`,
    );
  }

  return (
    <>
      <div className="mt-pair">
        <Field label={t`Interval`}>
          <input
            type="text"
            value={interval}
            placeholder="15m"
            onInput={(e) => {
              prefs.interval = e.target.value.trim();
              setInterval(e.target.value);
            }}
          />
        </Field>
        <Field label={t`IID (optional)`}>
          <input
            type="text"
            value={iid}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            onInput={(e) => {
              prefs.iid = e.target.value.trim();
              setIid(e.target.value);
            }}
          />
        </Field>
      </div>
      <p className="mt-hint">
        {t`With an area: what was placed there.`}
        {' '}
        {t`Without an area: the last pixels of the IID.`}
      </p>
      <div className="mt-actions">
        <button type="button" disabled={busy} onClick={() => submit('all')}>
          {busy ? '…' : t`Get Pixels`}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => submit('summary')}
        >{busy ? '…' : t`Get Users`}</button>
      </div>
      {info && (
        <Notice kind="info">
          {info.split('\n').map((line) => <span key={line}>{line}<br /></span>)}
        </Notice>
      )}
      {table && (
        <WatchTable
          key={table.ts}
          table={table}
          canvasId={canvasId}
          canvases={canvases}
        />
      )}
    </>
  );
}

export default {
  id: 'watch',
  icon: 'watch',
  label: () => t`Watch`,
  hint: () => t`Check who placed in an area`,
  lvl: USERLVL.TRIALMOD,
  needs: 'none',
  Panel: WatchPanel,
};
