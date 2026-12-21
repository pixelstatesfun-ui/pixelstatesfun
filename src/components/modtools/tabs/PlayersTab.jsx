/*
 * Modtools: players tab. Pick a group, pick an action, fill in what it
 * needs and run it. The actions are described in ../players/actions.js.
 */
import { useState } from 'preact/hooks';
import { t } from 'ttag';

import { useSelector } from '../../../store/react-redux/index.js';
import postModtools, { postModtoolsJson } from '../api.js';
import { visibleActions, GROUPS, FIELDS } from '../players/actions.js';
import { JsonResult, OnlineList } from '../players/results.jsx';
import {
  Card, Chips, CopyButton, Field, Notice, PillTabs, RunButton, NotAllowed,
} from '../ui.jsx';
import { USERLVL } from '../../../core/constants.js';

const EMPTY_VALUES = Object.fromEntries(
  Object.values(FIELDS).map(({ key }) => [key, '']),
);

function Input({ spec, value, onChange }) {
  const common = {
    value,
    maxLength: spec.maxLength,
    placeholder: spec.placeholder,
    inputMode: spec.inputMode,
    onInput: (e) => onChange(
      spec.trim ? e.target.value.trim() : e.target.value,
    ),
  };
  return (
    <Field
      label={spec.label()}
      hint={spec.hint?.()}
      wide={spec.kind === 'area'}
    >
      {spec.kind === 'area'
        ? <textarea rows={spec.rows} {...common} />
        : <input type="text" {...common} />}
    </Field>
  );
}

const errorText = (data) => (
  data.error || data.errors?.[0] || t`Unknown Error`
);

function PlayersTab() {
  const userlvl = useSelector((state) => state.user.userlvl);
  const actions = visibleActions(userlvl);
  const [group, setGroup] = useState(GROUPS[0][0]);
  const [actionId, setActionId] = useState(actions[0]?.id);
  const [values, setValues] = useState({ ...EMPTY_VALUES, duration: '3d' });
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState(null);

  if (userlvl < USERLVL.TRIALMOD) return <NotAllowed />;

  const groups = GROUPS.filter(([id]) => actions.some((a) => a.group === id));
  const inGroup = actions.filter((a) => a.group === group);
  const action = actions.find((a) => a.id === actionId) || inGroup[0];

  const select = (id) => {
    setActionId(id);
    setOutput(null);
  };
  const selectGroup = (id) => {
    setGroup(id);
    select(actions.find((a) => a.group === id)?.id);
  };

  async function run() {
    let request;
    try {
      request = action.prepare(values);
    } catch (error) {
      setOutput({ kind: 'error', text: error.message });
      return;
    }
    setBusy(true);
    const fields = action.raw ? request : { iidaction: action.id, ...request };
    try {
      if (action.output === 'json') {
        setOutput({ kind: 'json', data: await postModtoolsJson(fields) });
      } else if (action.output === 'online') {
        const data = await postModtoolsJson(fields);
        setOutput(Array.isArray(data)
          ? { kind: 'online', data }
          : { kind: 'error', text: errorText(data) });
      } else {
        setOutput({ kind: 'text', text: await postModtools(fields) });
      }
    } catch (error) {
      setOutput({ kind: 'error', text: error.message });
    }
    setBusy(false);
  }

  /* flips the whitelist of one IP of a proxy check without a new lookup */
  async function toggleWhitelist(entry) {
    if (!entry.iid || busy) return;
    setBusy(true);
    try {
      const text = await postModtools({
        iidaction: entry.isWhitelisted ? 'unwhitelist' : 'whitelist',
        iid: entry.iid,
      });
      let isWhitelisted;
      if (text.includes('whitelisted')) {
        isWhitelisted = true;
      } else if (text.includes('removed user from whitelist')
        || text.includes('not on whitelist')) {
        isWhitelisted = false;
      } else {
        throw new Error(text || t`Whitelist update failed`);
      }
      setOutput((old) => ({
        ...old,
        data: {
          ...old.data,
          entries: old.data.entries.map((item) => (
            item.ip === entry.ip ? { ...item, isWhitelisted } : item
          )),
        },
      }));
    } catch (error) {
      setOutput((old) => ({
        ...old, data: { ...old.data, error: error.message },
      }));
    }
    setBusy(false);
  }

  return (
    <div className="content mt">
      <Card title={t`Player`} icon="players">
        <PillTabs
          className="small"
          items={groups.map(([id, label]) => [id, label()])}
          value={group}
          onChange={selectGroup}
        />
        <Chips
          value={action?.id}
          onChange={select}
          options={inGroup.map((a) => [a.id, a.label()])}
        />
        {action?.fields.map((spec) => (
          <Input
            key={`${action.id}-${spec.key}`}
            spec={spec}
            value={values[spec.key]}
            onChange={(value) => setValues({ ...values, [spec.key]: value })}
          />
        ))}
        <RunButton
          label={t`Submit`}
          confirm={action?.confirm?.()}
          busy={busy}
          onRun={run}
        />
      </Card>

      {output?.kind === 'error' && <Notice kind="warn">{output.text}</Notice>}
      {output?.kind === 'text' && (
        <Card
          title={t`Response`}
          aside={<CopyButton text={output.text} label={t`Copy`} />}
        >
          <pre className="mt-output">{output.text}</pre>
        </Card>
      )}
      {output?.kind === 'json' && (
        <JsonResult
          result={output.data}
          onWhitelist={toggleWhitelist}
          busy={busy}
        />
      )}
      {output?.kind === 'online' && <OnlineList users={output.data} />}
    </div>
  );
}

export default PlayersTab;
