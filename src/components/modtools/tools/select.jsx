import { useState, useEffect } from 'preact/hooks';
import { t } from 'ttag';
import { Notice } from '../ui.jsx';
import Icon from '../icons.jsx';
import { pickOnMap, cancelMapPick } from '../../../ui/mapPick.js';
import { USERLVL } from '../../../core/constants.js';

/* the corner we wait for, in the order of the clicks */
const STEPS = [
  () => t`Click the first corner on the map.`,
  () => t`Click the opposite corner.`,
];

function Panel({ ctx: { area } }) {
  const [step, setStep] = useState(null);

  /* leaving the tool must not leave a click request behind */
  useEffect(() => cancelMapPick, []);

  async function select() {
    const corners = [];
    for (let i = 0; i < STEPS.length; i += 1) {
      setStep(i);
      // eslint-disable-next-line no-await-in-loop
      const cell = await pickOnMap();
      if (!cell) {
        setStep(null);
        return;
      }
      corners.push(cell);
    }
    area.fit(...corners);
    setStep(null);
  }

  if (step !== null) {
    return (
      <>
        <Notice kind="info">{STEPS[step]()}</Notice>
        <button type="button" onClick={cancelMapPick}>
          <Icon name="close" size={16} />
          {t`Cancel`}
        </button>
      </>
    );
  }

  return (
    <>
      <button type="button" className="mt-run" onClick={select}>
        {t`Select on map`}
      </button>
      {area.valid && (
        <Notice kind="ok">
          {area.tl} → {area.br} · {area.width} × {area.height} px
        </Notice>
      )}
    </>
  );
}

export default {
  id: 'select',
  icon: 'select',
  label: () => t`Select`,
  hint: () => t`Set the Work Area by clicking two corners on the map.`,
  lvl: USERLVL.JANNY,
  Panel,
};
