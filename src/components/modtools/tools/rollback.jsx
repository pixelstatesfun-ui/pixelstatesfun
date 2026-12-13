import { t } from 'ttag';
import { Notice } from '../ui.jsx';
import HistorySelect from '../../HistorySelect.jsx';
import postModtools from '../api.js';
import { USERLVL } from '../../../core/constants.js';
import rect from './rect.js';

function Options() {
  if (!window.ssv?.backupurl) {
    return <Notice kind="warn">{t`No history backups are configured.`}</Notice>;
  }
  return (
    <>
      <p className="mt-hint">
        {t`Pick the backup point to restore the area from.`}
      </p>
      <HistorySelect />
    </>
  );
}

export default {
  id: 'rollback',
  icon: 'rollback',
  label: () => t`Rollback`,
  hint: () => t`Rollback an area of the canvas to a backup point.`,
  lvl: USERLVL.JANNY,
  needs: 'area',
  danger: true,
  Options,
  ready: () => !!window.ssv?.backupurl,
  run: (ctx) => postModtools({
    rollbackdate: ctx.historicalDate,
    rollbacktime: ctx.historicalTime,
    ...rect(ctx),
  }),
};
