/*
 * Canvas tools. To add one, add an object to TOOLS:
 *   lvl     minimal user level
 *   needs   'area' (both corners) or 'corner' (top-left only)
 *   danger  asks for confirmation
 *   Options settings UI, gets the context and writes to ctx.opt
 *   run     returns the server's answer
 */
import { useState } from 'preact/hooks';
import { t } from 'ttag';
import useInterval from '../hooks/interval.js';
import HistorySelect from '../HistorySelect.jsx';
import { Chips } from './ui.jsx';
import postModtools from './api.js';
import createTemplateMask from './templateMask.js';
import { USERLVL } from '../../core/constants.js';

const rect = ({ canvasId, area }) => ({
  canvasid: canvasId, ulcoor: area.tl, brcoor: area.br,
});

function ProtectOptions({ opt, setOpt }) {
  return (
    <Chips
      value={opt.protaction || 'protect'}
      onChange={(protaction) => setOpt({ protaction })}
      options={[['protect', t`Protect`], ['unprotect', t`Unprotect`]]}
    />
  );
}

function ImageOptions({ opt, setOpt }) {
  return (
    <>
      <input
        type="file"
        accept="image/*"
        onChange={(e) => setOpt({ file: e.target.files[0] })}
      />
      <Chips
        value={opt.mode || 'build'}
        onChange={(mode) => setOpt({ mode })}
        options={[
          ['build', t`Build`],
          ['protect', t`Build + protect`],
          ['wipe', t`Wipe`],
        ]}
      />
    </>
  );
}

function FillOptions({ opt, setOpt, palette }) {
  return (
    <div className="mt-palette" role="group" aria-label={t`Color palette`}>
      {palette.colors.slice(1).map((color, i) => (
        <button
          key={color}
          type="button"
          aria-label={`Color ${i + 1}`}
          aria-pressed={opt.color === i + 1}
          style={{ backgroundColor: color }}
          onClick={() => setOpt({ color: i + 1 })}
        />
      ))}
    </div>
  );
}

function RollbackOptions() {
  if (!window.ssv?.backupurl) {
    return <p className="warn">{t`No history backups are configured.`}</p>;
  }
  return <HistorySelect />;
}

function CleanOptions({ opt, setOpt, canvases }) {
  const [status, setStatus] = useState(null);
  const refresh = () => postModtools({ cleanerstat: true })
    .then((text) => setStatus(JSON.parse(text)))
    .catch(() => setStatus(null));
  useInterval(refresh, 5000);

  return (
    <>
      <Chips
        value={opt.method || 'spare'}
        onChange={(method) => setOpt({ method })}
        options={['spare', 'spareext', 'spareextu', 'makenull', 'template']
          .map((m) => [m, m])}
      />
      <p className="mt-status">
        {status?.running
          ? `${status.method} · ${canvases[status.canvasId]?.title}`
            + ` · ${status.percent}`
          : t`Cleaner is not running`}
      </p>
      {status?.running && (
        <button
          type="button"
          onClick={() => postModtools({ cleanercancel: true }).then(refresh)}
        >{t`Stop cleaner`}</button>
      )}
    </>
  );
}

const TOOLS = [
  {
    id: 'protect',
    icon: '🛡',
    label: () => t`Protect`,
    lvl: USERLVL.JANNY,
    needs: 'area',
    Options: ProtectOptions,
    run: (ctx) => postModtools({
      protaction: ctx.opt.protaction || 'protect', ...rect(ctx),
    }),
  },
  {
    id: 'image',
    icon: '🖼',
    label: () => t`Image`,
    lvl: USERLVL.MOD,
    needs: 'corner',
    Options: ImageOptions,
    ready: ({ opt }) => !!opt.file,
    run: ({ canvasId, area, opt }) => postModtools({
      imageaction: opt.mode || 'build',
      image: opt.file,
      canvasid: canvasId,
      coords: area.tl,
    }),
  },
  {
    id: 'fill',
    icon: '🪣',
    label: () => t`Fill`,
    lvl: USERLVL.MOD,
    needs: 'area',
    danger: true,
    Options: FillOptions,
    ready: ({ opt }) => !!opt.color,
    run: (ctx) => postModtools({
      pastecolor: true, colorindex: ctx.opt.color, ...rect(ctx),
    }),
  },
  {
    id: 'rollback',
    icon: '↺',
    label: () => t`Rollback`,
    lvl: USERLVL.JANNY,
    needs: 'area',
    danger: true,
    Options: RollbackOptions,
    ready: () => !!window.ssv?.backupurl,
    run: (ctx) => postModtools({
      rollbackdate: ctx.historicalDate,
      rollbacktime: ctx.historicalTime,
      ...rect(ctx),
    }),
  },
  {
    id: 'clean',
    icon: '🧹',
    label: () => t`Clean`,
    lvl: USERLVL.MOD,
    needs: 'area',
    danger: true,
    Options: CleanOptions,
    run: async (ctx) => {
      const method = ctx.opt.method || 'spare';
      return postModtools({
        cleaneraction: method,
        ...rect(ctx),
        ...(method === 'template' && {
          templatecolors: await createTemplateMask(
            ctx.canvasId, ctx.area.tl, ctx.area.br,
            ctx.templates, ctx.palette,
          ),
        }),
      });
    },
  },
];

export default TOOLS;
