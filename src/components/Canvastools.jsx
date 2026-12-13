/*
 * Modtools: canvas tab
 */
import { useState, useEffect } from 'preact/hooks';
import { memo } from 'preact/compat';
import { t } from 'ttag';

import {
  useSelector, shallowEqual, useDispatch,
} from '../store/react-redux/index.js';
import { selectCanvas } from '../store/actions/index.js';
import { USERLVL } from '../core/constants.js';
import useArea from './modtools/area.js';
import TOOLS from './modtools/tools.jsx';
import { Card, RunButton } from './modtools/ui.jsx';

function ModCanvastools() {
  const state = useSelector((s) => ({
    userlvl: s.user.userlvl,
    canvasId: s.canvas.canvasId,
    canvases: s.canvas.canvases,
    palette: s.canvas.palette,
    templates: s.templates.list,
    historicalDate: s.canvas.historicalDate,
    historicalTime: s.canvas.historicalTime,
  }), shallowEqual);
  const dispatch = useDispatch();
  const area = useArea();
  const [toolId, setToolId] = useState(null);
  const [opt, setOptions] = useState({});
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState([]);

  /* colours and files must not survive a tool or canvas change */
  useEffect(() => setOptions({}), [toolId, state.canvasId]);

  if (state.userlvl < USERLVL.JANNY) {
    return <div className="content"><h1>{t`Not Allowed`}</h1></div>;
  }

  const tools = TOOLS.filter((tool) => state.userlvl >= tool.lvl);
  const tool = tools.find(({ id }) => id === toolId);
  const ctx = {
    ...state, area, opt, setOpt: (v) => setOptions((o) => ({ ...o, ...v })),
  };
  const placed = tool?.needs === 'corner' ? area.hasCorner : area.valid;
  const size = `${area.width} × ${area.height} px`;

  async function run() {
    setBusy(true);
    let ok = true;
    let text;
    try {
      text = await tool.run(ctx);
    } catch (error) {
      ok = false;
      text = error.message;
    }
    setLog((l) => [
      { id: Date.now(), ok, text: `${tool.label()}: ${text}` }, ...l,
    ].slice(0, 5));
    setBusy(false);
  }

  return (
    <div className="content mt">
      <Card title={t`Work area`}>
        <select
          value={state.canvasId}
          onChange={(e) => dispatch(selectCanvas(e.target.value))}
        >
          {Object.entries(state.canvases).filter(([, c]) => !c.v)
            .map(([id, c]) => <option key={id} value={id}>{c.title}</option>)}
        </select>
        <div className="mt-corners">
          {[['tl', t`Top-left corner`], ['br', t`Bottom-right corner`]]
            .map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type="text"
                  value={area[key]}
                  placeholder="X_Y or URL"
                  onChange={(e) => area.set(key, e.target.value)}
                />
              </label>
            ))}
        </div>
        <p className="mt-status">
          {area.valid ? size : t`Paste two coordinates or links`}
        </p>
      </Card>

      <Card title={t`Tools`}>
        <div className="mt-grid">
          {tools.map(({
            id, icon, label, danger,
          }) => (
            <button
              key={id}
              type="button"
              className={danger ? 'danger' : ''}
              aria-pressed={toolId === id}
              onClick={() => setToolId(id)}
            >
              <span aria-hidden="true">{icon}</span>
              {label()}
            </button>
          ))}
        </div>
      </Card>

      {tool && (
        <Card key={tool.id} title={tool.label()} danger={tool.danger}>
          <tool.Options {...ctx} />
          <RunButton
            label={busy ? '…' : tool.label()}
            confirm={tool.danger && `${t`Tap again`}: ${size}`}
            disabled={busy || !placed || tool.ready?.(ctx) === false}
            onRun={run}
          />
          {!placed && <p className="warn">{t`Set the work area first`}</p>}
        </Card>
      )}

      <div aria-live="polite">
        {log.map((entry) => (
          <p key={entry.id} className={entry.ok ? 'mt-log' : 'mt-log warn'}>
            {entry.text}
          </p>
        ))}
      </div>
    </div>
  );
}

export default memo(ModCanvastools);
