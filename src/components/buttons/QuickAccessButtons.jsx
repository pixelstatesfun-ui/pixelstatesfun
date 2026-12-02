import { memo } from 'preact/compat';
import { useContext } from 'preact/hooks';
import { useSelector, shallowEqual } from '../../store/react-redux/index.js';
import { t } from 'ttag';

import MdPerson from '../../icons/MdPerson.svg';
import FaFire from '../../icons/icons-flame.svg';
import FaHandshake from '../../icons/FaHandshake.svg';
import FaPaintRoller from '../../icons/FaPaintRoller.svg';
import FaShieldAlt from '../../icons/FaShieldAlt.svg';
import useLink from '../hooks/link.js';
import MenuContext from '../context/menu.js';
import { isAnyOverlayMenuOrWindowOpen } from '../../utils/hudVisibility.js';

const QuickAccessButtons = () => {
  const menuContext = useContext(MenuContext);
  const openMenuId = menuContext?.openMenuId || null;
  const [
    isLoggedIn, templatesAvailable, windows, showWindows, alertOpen,
  ] = useSelector((state) => [
    Boolean(state.user.name),
    state.templates.available,
    state.windows?.windows || [],
    state.windows?.showWindows ?? true,
    Boolean(state.alert?.open),
  ], shallowEqual);
  const link = useLink();

  if (isAnyOverlayMenuOrWindowOpen({
    windows, showWindows, alertOpen, openMenuId,
  })) {
    return null;
  }

  return (
    <div className="quickaccess-buttons">
      <button
        type="button"
        id="quickuserarea"
        className="actionbuttons quickaccess-button"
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
        id="quickdiplomacy"
        className="actionbuttons quickaccess-button"
        title={t`Diplomacy`}
        aria-label={t`Diplomacy`}
        onClick={() => link('DIPLOMACY', {
          target: 'parent',
          reuse: true,
          args: { page: 'news' },
        })}
      >
        <FaHandshake />
      </button>

      {templatesAvailable && (
        <button
          type="button"
          id="quicktemplates"
          className="actionbuttons quickaccess-button"
          title={t`Templates`}
          aria-label={t`Templates`}
          onClick={() => link('TEMPLATES', { target: 'parent', reuse: true })}
        >
          <FaPaintRoller />
        </button>
      )}

      <button
        type="button"
        id="quickfire"
        className="actionbuttons quickaccess-button"
        title="Fire"
        aria-label="Fire"
        onClick={() => link('FIRE', {
          target: 'parent',
          reuse: true,
        })}
      >
        <FaFire />
      </button>
    </div>
  );
};

export default memo(QuickAccessButtons);
