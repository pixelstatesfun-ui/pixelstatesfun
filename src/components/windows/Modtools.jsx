/*
 * Modtools. A bar of tabs, each tab lives in ../modtools/tabs/. To add one,
 * add a line to TABS: id: [component, minimal user level, label(), icon].
 */
import { useLayoutEffect, useContext, useCallback } from 'preact/hooks';
import { memo } from 'preact/compat';
import { t } from 'ttag';
import { useSelector } from '../../store/react-redux/index.js';

import WindowContext from '../context/window.js';
import CanvasTab from '../modtools/tabs/CanvasTab.jsx';
import GeneralTab from '../modtools/tabs/GeneralTab.jsx';
import PlayersTab from '../modtools/tabs/PlayersTab.jsx';
import LogsTab from '../modtools/tabs/LogsTab.jsx';
import { PillTabs } from '../modtools/ui.jsx';
import { USERLVL } from '../../core/constants.js';

const TABS = {
  Canvas: [CanvasTab, USERLVL.JANNY, () => t`Canvas`, 'canvas'],
  General: [GeneralTab, USERLVL.ADMIN, () => t`General`, 'general'],
  Players: [PlayersTab, USERLVL.TRIALMOD, () => t`Players`, 'players'],
  Logs: [LogsTab, USERLVL.CHATMOD, () => t`Logs`, 'logs'],
};

/* names of tabs from before the redesign, old links still open something */
const ALIASES = { Watch: 'Canvas', IID: 'Players' };

function Modtools() {
  const { args, setArgs, setTitle } = useContext(WindowContext);
  const activeTab = ALIASES[args.activeTab] || args.activeTab;

  const setActiveTab = useCallback((id) => {
    setArgs({ activeTab: id });
    setTitle(TABS[id][2]());
  }, [setArgs, setTitle]);

  const userlvl = useSelector((state) => state.user.userlvl);
  const parts = Object.keys(TABS).filter((id) => userlvl >= TABS[id][1]);

  useLayoutEffect(() => {
    if (!activeTab || !parts.includes(activeTab)) {
      setActiveTab(parts[0]);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, parts.join(',')]);

  const Content = TABS[activeTab]?.[0];

  return (
    <>
      {parts.length > 1 && (
        <div className="content mt">
          <PillTabs
            items={parts.map((id) => [id, TABS[id][2](), TABS[id][3]])}
            value={activeTab}
            onChange={setActiveTab}
          />
        </div>
      )}
      {Content && <Content />}
    </>
  );
}

export default memo(Modtools);
