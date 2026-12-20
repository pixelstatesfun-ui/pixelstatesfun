import { memo } from 'preact/compat';
import fileDownload from 'js-file-download';
import { t } from 'ttag';

import {
  useSelector,
  useStore,
  shallowEqual,
} from '../../store/react-redux/index.js';
import { getRenderer } from '../../ui/rendererFactory.js';
import { CANVAS_TYPES } from '../../core/constants.js';
import MdPerson from '../../icons/MdPerson.svg';
import FaFire from '../../icons/icons-flame.svg';
import FaPaintRoller from '../../icons/FaPaintRoller.svg';
import FaShieldAlt from '../../icons/FaShieldAlt.svg';
import FaFlipboard from '../../icons/FaFlipboard.svg';
import FaCog from '../../icons/FaCog.svg';
import FaQuestion from '../../icons/FaQuestion.svg';
import MdFileDownload from '../../icons/MdFileDownload.svg';
import Md3dRotation from '../../icons/Md3dRotation.svg';
import { hasObstructingWindow } from '../../utils/hudVisibility.js';
import { safeReplaceAll } from '../../utils/browserCompat.js';
import useLink from '../hooks/link.js';

function downloadScreenshot() {
  const renderer = getRenderer();
  const viewport = renderer?.getViewport?.();
  if (!viewport) return;
  const filename = `pixelstates-${
    safeReplaceAll(window.location.hash.replace('#', ''), ',', '-')
  }.png`;
  viewport.toBlob((blob) => {
    if (blob) {
      fileDownload(blob, filename);
    }
  });
}

const QuickAccessButtons = () => {
  const [
    isLoggedIn,
    quickAccessOpen,
    rendererType,
    obstructingWindowOpen,
  ] = useSelector((state) => [
    Boolean(state.user?.name),
    state.gui?.quickAccessOpen ?? true,
    state.canvas?.rendererType,
    hasObstructingWindow(state.windows),
  ], shallowEqual);
  const store = useStore();
  const link = useLink();

  const openGlobeView = () => {
    const canvas = store.getState().canvas || {};
    const {
      canvasIdent = 'd',
      canvasId = 0,
      canvasSize = 256,
      view = [0, 0],
    } = canvas;
    const [x, y] = Array.isArray(view) ? view.map(Math.round) : [0, 0];
    // eslint-disable-next-line max-len
    window.location.href = `globe#${canvasIdent},${canvasId},${canvasSize},${x},${y}`;
  };

  const menuTabIndex = quickAccessOpen ? 0 : -1;

  return (
    <>
      <button
        type="button"
        id="quickcanvas"
        className="actionbuttons quickaccess-button quickaccess-standalone"
        title={t`Canvas Selection`}
        aria-label={t`Canvas Selection`}
        onClick={() => link('CANVAS_SELECTION', {
          target: 'parent',
          reuse: true,
        })}
      >
        <FaFlipboard />
      </button>

      {rendererType !== CANVAS_TYPES.THREED && !obstructingWindowOpen && (
        <button
          type="button"
          id="quickglobe"
          className="actionbuttons quickaccess-button quickaccess-standalone"
          title={t`Globe View`}
          aria-label={t`Globe View`}
          onClick={openGlobeView}
        >
          <Md3dRotation />
        </button>
      )}

      <div
        id="quickaccess-menu"
        className={`quickaccess-buttons${quickAccessOpen ? '' : ' is-collapsed'}`}
        aria-hidden={!quickAccessOpen}
      >
        <button
          type="button"
          id="quickuserarea"
          className="actionbuttons quickaccess-button"
          tabIndex={menuTabIndex}
          title={isLoggedIn ? t`User Area` : t`Log in`}
          aria-label={isLoggedIn ? t`User Area` : t`Log in`}
          onClick={() => link('USERAREA', { target: 'parent', reuse: true })}
        >
          <MdPerson />
        </button>

        <button
          type="button"
          id="quickfactions"
          className="actionbuttons quickaccess-button"
          tabIndex={menuTabIndex}
          title={t`Factions`}
          aria-label={t`Factions`}
          onClick={() => link('MYFACTIONS', {
            target: 'parent',
            reuse: true,
            args: { page: 'list' },
          })}
        >
          <FaShieldAlt />
        </button>

        <button
          type="button"
          id="quicktemplates"
          className="actionbuttons quickaccess-button"
          tabIndex={menuTabIndex}
          title={t`Templates`}
          aria-label={t`Templates`}
          onClick={() => link('TEMPLATES', { target: 'parent', reuse: true })}
        >
          <FaPaintRoller />
        </button>

        <button
          type="button"
          id="quickinventorymarket"
          className="actionbuttons quickaccess-button"
          tabIndex={menuTabIndex}
          title={t`Inventory & Market`}
          aria-label={t`Inventory & Market`}
          onClick={() => link('INVENTORY_MARKET', {
            target: 'parent',
            reuse: true,
          })}
        >
          <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
            <path d="M9 4a3 3 0 0 1 6 0h2.5A2.5 2.5 0 0 1 20 6.5v12a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-12A2.5 2.5 0 0 1 6.5 4H9zm2 0h2a1 1 0 0 0-2 0zM6.5 6a.5.5 0 0 0-.5.5V10h12V6.5a.5.5 0 0 0-.5-.5h-11zM18 12H6v6.5a.5.5 0 0 0 .5.5h11a.5.5 0 0 0 .5-.5V12zm-7.5 1.5h3a.75.75 0 0 1 0 1.5h-3a.75.75 0 0 1 0-1.5z" />
          </svg>
        </button>

        <button
          type="button"
          id="quickfire"
          className="actionbuttons quickaccess-button"
          tabIndex={menuTabIndex}
          title="Fire"
          aria-label="Fire"
          onClick={() => link('FIRE', {
            target: 'parent',
            reuse: true,
          })}
        >
          <FaFire />
        </button>

        <button
          type="button"
          id="quicksettings"
          className="actionbuttons quickaccess-button"
          tabIndex={menuTabIndex}
          title={t`Settings`}
          aria-label={t`Settings`}
          onClick={() => link('SETTINGS', {
            target: 'parent',
            reuse: true,
          })}
        >
          <FaCog />
        </button>

        <button
          type="button"
          id="quickscreenshot"
          className="actionbuttons quickaccess-button"
          tabIndex={menuTabIndex}
          title={t`Make Screenshot`}
          aria-label={t`Make Screenshot`}
          onClick={downloadScreenshot}
        >
          <MdFileDownload />
        </button>

        <button
          type="button"
          id="quickhelp"
          className="actionbuttons quickaccess-button"
          tabIndex={menuTabIndex}
          title={t`Help`}
          aria-label={t`Help`}
          onClick={() => link('HELP', {
            target: 'parent',
            reuse: true,
          })}
        >
          <FaQuestion />
        </button>
      </div>
    </>
  );
};

export default memo(QuickAccessButtons);
