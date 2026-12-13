/*
 * Modtools: canvas tab. The work area on top, the tool buttons below it and
 * the settings of the selected tool under those. Tools live in ../tools/.
 */
import { useState, useEffect } from 'preact/hooks';
import { t } from 'ttag';

import {
  useSelector, shallowEqual, useDispatch,
} from '../../../store/react-redux/index.js';
import { selectCanvas } from '../../../store/actions/index.js';
import { USERLVL } from '../../../core/constants.js';
import useArea from '../area.js';
import TOOLS from '../tools/index.js';
import Icon from '../icons.jsx';
import {
  Card, Field, Notice, RunButton, ToolGrid, NotAllowed,
} from '../ui.jsx';

const isDanger = (tool, ctx) => (
  typeof tool.danger === 'function' ? tool.danger(ctx) : !!tool.danger
);

function WorkArea({ area, canvasId, canvases }) {
  const dispatch = useDispatch();
  /* a finished area folds into one line, Edit opens it again */
  const [editing, setEditing] = useState(!area.valid);
  const canvasTitle = canvases[canvasId]?.title;

  if (area.valid && !editing) {
    return (
      <Card
        title={t`Work Area`}
        icon="canvas"
        aside={(
          <button type="button" onClick={() => setEditing(true)}>
            <Icon name="edit" size={16} />
            {t`Edit`}
          </button>
        )}
      >
        <p className="mt-summary">
          <strong>{canvasTitle}</strong>
          <span>{area.tl} → {area.br}</span>
          <span>{area.width} × {area.height} px</span>
        </p>
      </Card>
    );
  }

  return (
    <Card title={t`Work Area`} icon="canvas">
      <Field label={t`Canvas`}>
        <select
          value={canvasId}
          onChange={(e) => dispatch(selectCanvas(e.target.value))}
        >
          {Object.entries(canvases)
            .filter(([, canvas]) => !canvas.v)
            .map(([id, canvas]) => (
              <option key={id} value={id}>{canvas.title}</option>
            ))}
        </select>
      </Field>
      <div className="mt-pair">
        {[['tl', t`Top-left corner`], ['br', t`Bottom-right corner`]]
          .map(([corner, label]) => (
            <Field key={corner} label={label}>
              <div className="mt-input-btn">
                <input
                  type="text"
                  value={area[corner]}
                  placeholder="X_Y"
                  onChange={(e) => area.set(corner, e.target.value)}
                />
                <button
                  type="button"
                  title={t`Use the cursor position or the screen center`}
                  onClick={() => area.pick(corner)}
                ><Icon name="target" size={18} /></button>
              </div>
            </Field>
          ))}
      </div>
      <div className="mt-actions">
        {area.valid && (
          <button type="button" onClick={() => setEditing(false)}>
            <Icon name="check" size={16} />
            {t`Done`}
          </button>
        )}
        <button type="button" onClick={area.clear}>
          <Icon name="close" size={16} />
          {t`Clear`}
        </button>
        {area.valid && (
          <span className="mt-size">{area.width} × {area.height} px</span>
        )}
      </div>
      <p className="mt-hint">
        {t`Paste coordinates or a link, or use the target button.`}
      </p>
    </Card>
  );
}

function ToolRunner({ tool, ctx }) {
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState([]);
  const { area } = ctx;

  const placed = {
    area: area.valid,
    corner: area.hasCorner,
    none: true,
  }[tool.needs];
  const size = `${area.width} × ${area.height} px`;
  const danger = isDanger(tool, ctx);
  const label = tool.runLabel ? tool.runLabel() : tool.label();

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
    setLog((entries) => [
      { id: Date.now(), ok, text: `${tool.label()}: ${text}` }, ...entries,
    ].slice(0, 5));
    setBusy(false);
  }

  return (
    <Card title={tool.label()} icon={tool.icon} danger={danger}>
      {tool.hint && <p className="mt-hint">{tool.hint()}</p>}
      {tool.Options && <tool.Options {...ctx} />}
      <RunButton
        label={label}
        confirm={danger && `${t`Tap again`}: ${size}`}
        busy={busy}
        disabled={!placed || tool.ready?.(ctx) === false}
        onRun={run}
      />
      {!placed && <Notice kind="warn">{t`Set the work area first`}</Notice>}
      <div aria-live="polite">
        {log.map((entry) => (
          <Notice key={entry.id} kind={entry.ok ? 'ok' : 'warn'}>
            {entry.text}
          </Notice>
        ))}
      </div>
    </Card>
  );
}

function CanvasTab() {
  const state = useSelector((s) => ({
    userlvl: s.user.userlvl,
    canvasId: s.canvas.canvasId,
    canvases: s.canvas.canvases,
    palette: s.canvas.palette,
    templates: s.templates.list,
    historicalDate: s.canvas.historicalDate,
    historicalTime: s.canvas.historicalTime,
  }), shallowEqual);
  const area = useArea();
  const [toolId, setToolId] = useState(null);
  const [opt, setOptions] = useState({});

  /* colours and files must not survive a tool or canvas change */
  useEffect(() => setOptions({}), [toolId, state.canvasId]);

  if (state.userlvl < USERLVL.JANNY) return <NotAllowed />;

  const tools = TOOLS.filter((tool) => state.userlvl >= tool.lvl);
  const tool = tools.find(({ id }) => id === toolId);
  const ctx = {
    ...state,
    area,
    opt,
    setOpt: (value) => setOptions((old) => ({ ...old, ...value })),
  };

  return (
    <div className="content mt">
      <WorkArea
        area={area}
        canvasId={state.canvasId}
        canvases={state.canvases}
      />
      <Card title={t`Tools`} icon="general">
        <ToolGrid
          tools={tools.map((item) => ({
            id: item.id,
            icon: item.icon,
            label: item.label(),
            danger: isDanger(item, ctx),
          }))}
          value={toolId}
          onChange={setToolId}
        />
      </Card>
      {tool?.Panel && (
        <Card key={tool.id} title={tool.label()} icon={tool.icon}>
          {tool.hint && <p className="mt-hint">{tool.hint()}</p>}
          <tool.Panel ctx={ctx} />
        </Card>
      )}
      {tool && !tool.Panel && (
        <ToolRunner key={tool.id} tool={tool} ctx={ctx} />
      )}
    </div>
  );
}

export default CanvasTab;
