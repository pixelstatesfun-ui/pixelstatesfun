import { t } from 'ttag';
import { Chips } from '../ui.jsx';
import postModtools from '../api.js';
import { USERLVL } from '../../../core/constants.js';
import rect from './rect.js';

function Options({ opt, setOpt }) {
  return (
    <Chips
      value={opt.protaction || 'protect'}
      onChange={(protaction) => setOpt({ protaction })}
      options={[['protect', t`Protect`], ['unprotect', t`Unprotect`]]}
    />
  );
}

export default {
  id: 'protect',
  icon: 'protect',
  label: () => t`Protect`,
  hint: () => t`Protect or unprotect the area against placing pixels.`,
  lvl: USERLVL.JANNY,
  needs: 'area',
  Options,
  run: (ctx) => postModtools({
    protaction: ctx.opt.protaction || 'protect',
    ...rect(ctx),
  }),
};
