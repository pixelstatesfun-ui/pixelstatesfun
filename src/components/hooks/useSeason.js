/*
 * Current seasonal theme (see utils/seasonal.js) taking the user's
 * settings into account: the holiday theme can be switched off and the
 * snow is dropped in potato mode.
 * The date is read once when the component mounts, so a theme starts
 * with the next page load.
 */

import { useMemo } from 'preact/hooks';

import { useSelector } from '../../store/react-redux/index.js';
import { getSeason } from '../../utils/seasonal.js';

export default function useSeason() {
  const enabled = useSelector((state) => state.gui.holidayTheme ?? true);
  const isPotato = useSelector((state) => state.gui.isPotato);

  return useMemo(() => {
    const season = enabled ? getSeason() : null;
    if (!season) return null;
    return { ...season, snow: season.snow && !isPotato };
  }, [enabled, isPotato]);
}
