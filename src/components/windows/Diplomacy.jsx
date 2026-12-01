/*
 * Dedicated Diplomacy window (Diplomatic News, Diplomacy, My Faction)
 */
import MyFactions from './MyFactions.jsx';
import { MENU_MODES } from '../../utils/diplomacyMenu.js';

const Diplomacy = () => <MyFactions mode={MENU_MODES.DIPLOMACY} />;

export default Diplomacy;
