/*
 * Quiet holiday decoration for the whole page: a thin garland at the top
 * and a few slow snowflakes. Never blocks clicks.
 * Also sets data-season on <html> so that CSS can react to the season.
 */

import { useEffect } from 'preact/hooks';
import { memo } from 'preact/compat';

import useSeason from './hooks/useSeason.js';
import Snowflakes from './Snowflakes.jsx';

function SeasonalOverlay() {
  const season = useSeason();
  const seasonId = season?.id;

  useEffect(() => {
    const root = document.documentElement;
    if (seasonId) {
      root.dataset.season = seasonId;
    } else {
      delete root.dataset.season;
    }
    return () => {
      delete root.dataset.season;
    };
  }, [seasonId]);

  if (!season) return null;

  return (
    <div className="seasonal-overlay" aria-hidden="true">
      {season.garland && <div className="garland is-page" />}
      {season.snow && <Snowflakes count={22} />}
    </div>
  );
}

export default memo(SeasonalOverlay);
