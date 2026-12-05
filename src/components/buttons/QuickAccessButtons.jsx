import { memo } from 'preact/compat';
import { useSelector, shallowEqual } from '../../store/react-redux/index.js';
import { t } from 'ttag';

import MdPerson from '../../icons/MdPerson.svg';
import FaFire from '../../icons/icons-flame.svg';
import FaHandshake from '../../icons/FaHandshake.svg';
import FaPaintRoller from '../../icons/FaPaintRoller.svg';
import FaShieldAlt from '../../icons/FaShieldAlt.svg';
import useLink from '../hooks/link.js';

const QuickAccessButtons = () => {
  const [isLoggedIn, templatesAvailable] = useSelector((state) => [
    Boolean(state.user.name),
    state.templates.available,
  ], shallowEqual);
  const link = useLink();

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
          args: { page: 'diplomacy' },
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
        id="quickinventorymarket"
        className="actionbuttons quickaccess-button"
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
