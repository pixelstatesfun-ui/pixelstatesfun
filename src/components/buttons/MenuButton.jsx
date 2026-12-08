/*
 * Menu Button on top left — toggles QuickAccessButtons column
 */
import { t } from 'ttag';

import MdExpandMore from '../../icons/MdExpandMore.svg';
import MdExpandLess from '../../icons/MdExpandLess.svg';
import { useDispatch, useSelector } from '../../store/react-redux/index.js';
import { toggleQuickAccess } from '../../store/actions/index.js';

const MenuButton = () => {
  const isOpen = useSelector((state) => state.gui?.quickAccessOpen ?? true);
  const dispatch = useDispatch();

  const handleToggle = () => {
    dispatch(toggleQuickAccess());
  };

  return (
    <div
      id="menubutton"
      className={`actionbuttons${isOpen ? ' pressed' : ''}`}
      role="button"
      tabIndex={0}
      aria-expanded={isOpen}
      aria-controls="quickaccess-menu"
      title={isOpen ? t`Hide menu` : t`Show menu`}
      aria-label={isOpen ? t`Hide menu` : t`Show menu`}
      onClick={handleToggle}
      onKeyDown={(evt) => {
        if (evt.key === 'Enter' || evt.key === ' ') {
          evt.preventDefault();
          handleToggle();
        }
      }}
    >
      {isOpen ? <MdExpandLess /> : <MdExpandMore />}
    </div>
  );
};

export default MenuButton;
