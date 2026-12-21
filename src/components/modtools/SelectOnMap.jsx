/*
 * "Select on map": click two opposite corners on the map and the work
 * area is set. Replaces typing or picking both corners one by one.
 */
import { useState, useEffect } from 'preact/hooks';
import { t } from 'ttag';

import { Notice } from './ui.jsx';
import Icon from './icons.jsx';
import { pickOnMap, cancelMapPick } from '../../ui/mapPick.js';

/* the corner we wait for, in the order of the clicks */
const STEPS = [
  () => t`Click the first corner on the map.`,
  () => t`Click the opposite corner.`,
];

function SelectOnMap({ area, onSelected }) {
  const [step, setStep] = useState(null);

  /* leaving the tab must not leave a click request behind */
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
    if (onSelected) onSelected();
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
    <button type="button" className="mt-run" onClick={select}>
      <Icon name="select" size={16} />
      {t`Select on map`}
    </button>
  );
}

export default SelectOnMap;
