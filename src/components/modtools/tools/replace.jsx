import { t } from 'ttag';
import { PaletteGrid } from '../ui.jsx';
import postModtools from '../api.js';
import { USERLVL } from '../../../core/constants.js';
import rect from './rect.js';

function Options({ opt, setOpt, palette }) {
  return (
    <>
      <PaletteGrid
        colors={palette.colors}
        value={opt.from}
        label={t`Replace`}
        onChange={(from) => setOpt({ from })}
      />
      <PaletteGrid
        colors={palette.colors}
        value={opt.to}
        label={t`With`}
        onChange={(to) => setOpt({ to })}
      />
    </>
  );
}

export default {
  id: 'replace',
  icon: 'replace',
  label: () => t`Replace`,
  hint: () => t`Replace one color with another in the area.`,
  lvl: USERLVL.MOD,
  needs: 'area',
  danger: true,
  Options,
  ready: ({ opt }) => !!opt.from && !!opt.to && opt.from !== opt.to,
  run: (ctx) => postModtools({
    replacecolor: true,
    fromcolor: ctx.opt.from,
    tocolor: ctx.opt.to,
    ...rect(ctx),
  }),
};
