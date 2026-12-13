import { useState } from 'preact/hooks';
import { t } from 'ttag';

import useInterval from '../../hooks/interval.js';
import { Chips, Notice } from '../ui.jsx';
import postModtools from '../api.js';
import createTemplateMask from '../templateMask.js';
import { USERLVL } from '../../../core/constants.js';
import rect from './rect.js';

const METHODS = ['spare', 'spareext', 'spareextu', 'makenull', 'template'];

const DESCRIPTIONS = {
  spare: () => t`Clean spare pixels that are surrounded by unset pixels`,
  spareext: () => t`Clean spots of up to two spare pixels`,
  spareextu: () => t`Clean pixels whose set neighbors all have the same color`,
  makenull: () => t`Reset every pixel of the area to unset`,
  template: () => t`Paint over pixels that differ from the enabled templates`,
};

function Options({ opt, setOpt, canvases }) {
  const [status, setStatus] = useState(null);
  const method = opt.method || 'spare';

  const refresh = () => postModtools({ cleanerstat: true })
    .then((text) => setStatus(JSON.parse(text)))
    .catch(() => setStatus(null));
  useInterval(refresh, 5000);

  const running = status?.running;
  const title = canvases[status?.canvasId]?.title;

  return (
    <>
      <Chips
        value={method}
        onChange={(next) => setOpt({ method: next })}
        options={METHODS.map((m) => [m, m])}
      />
      <p className="mt-hint">{DESCRIPTIONS[method]()}</p>
      <Notice kind={running ? 'ok' : 'info'}>
        {running
          ? `${t`Status`}: ${status.method} · ${title} · ${status.percent}`
          : `${t`Status`}: ${t`Not running`}`}
      </Notice>
      {running && (
        <button
          type="button"
          onClick={() => postModtools({ cleanercancel: true }).then(refresh)}
        >{t`Stop cleaner`}</button>
      )}
    </>
  );
}

export default {
  id: 'clean',
  icon: 'clean',
  label: () => t`Clean`,
  hint: () => t`Run the canvas cleaner over the area.`,
  runLabel: () => t`Start cleaner`,
  lvl: USERLVL.MOD,
  needs: 'area',
  danger: true,
  Options,
  run: async (ctx) => {
    const method = ctx.opt.method || 'spare';
    return postModtools({
      cleaneraction: method,
      ...rect(ctx),
      ...(method === 'template' && {
        templatecolors: await createTemplateMask(
          ctx.canvasId, ctx.area.tl, ctx.area.br, ctx.templates, ctx.palette,
        ),
      }),
    });
  },
};
