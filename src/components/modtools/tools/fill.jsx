import { t } from 'ttag';
import { PaletteGrid } from '../ui.jsx';
import postModtools from '../api.js';
import { USERLVL } from '../../../core/constants.js';
import rect from './rect.js';

function Options({ opt, setOpt, palette }) {
  return (
    <PaletteGrid
      colors={palette.colors}
      value={opt.color}
      label={t`Color`}
      onChange={(color) => setOpt({ color })}
    />
  );
}

export default {
  id: 'fill',
  icon: 'fill',
  label: () => t`Fill`,
  hint: () => t`Fill the whole area with one color.`,
  lvl: USERLVL.MOD,
  needs: 'area',
  danger: true,
  Options,
  ready: ({ opt }) => !!opt.color,
  run: (ctx) => postModtools({
    pastecolor: true,
    colorindex: ctx.opt.color,
    ...rect(ctx),
  }),
};
