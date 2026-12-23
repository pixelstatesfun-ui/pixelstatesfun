/**
 * Notifications
 *
 */
import { t } from 'ttag';

import {
  safeRequestNotificationPermission,
  safeShowNotification,
} from '../../utils/browserCompat.js';

export default (store) => (next) => (action) => {
  try {
    if (!document.hasFocus()) {
      switch (action.type) {
        case 's/REC_ME': {
          if (typeof window !== 'undefined'
            && window.Notification
            && Notification.permission !== 'granted'
            && Notification.permission !== 'denied'
          ) {
            safeRequestNotificationPermission();
          }
          break;
        }

        case 'COOLDOWN_END': {
          const state = store.getState();

          // do not notify if last cooldown end was <15s ago
          const { lastCoolDownEnd } = state.user;
          if (lastCoolDownEnd
            && lastCoolDownEnd + 15000 > Date.now()) {
            break;
          }

          safeShowNotification(t`Your next pixels are ready`, {
            icon: '/tile.png',
            silent: false,
            vibrate: [200, 100],
            body: t`You can now place more on PixelStates :)`,
          });
          break;
        }

        default:
          // nothing
      }
    }
  } catch (e) {
    console.error(e);
  }
  return next(action);
};
