/*
 * top left main menu
 */

// settings cog wheel
import FaCog from '../../icons/FaCog.svg';
// Questionmark
import FaQuestion from '../../icons/FaQuestion.svg';
// canvas icon
import FaFlipboard from '../../icons/FaFlipboard.svg';
// download symbol
import MdFileDownload from '../../icons/MdFileDownload.svg';
// 3d symbol,
import Md3dRotation from '../../icons/Md3dRotation.svg';
// bar chart
import IoIosStats from '../../icons/IoIosStats.svg';
// announcements megaphone
import FaBullhorn from '../../icons/FaBullhorn.svg';
import fileDownload from 'js-file-download';
import { t } from 'ttag';

import { getRenderer } from '../../ui/rendererFactory.js';
import { CANVAS_TYPES } from '../../core/constants.js';
import { safeReplaceAll } from '../../utils/browserCompat.js';

function download() {
  const renderer = getRenderer();
  const viewport = renderer.getViewport();
  if (!viewport) return;
  const filename = `pixelstates-${
    safeReplaceAll(window.location.hash.replace('#', ''), ',', '-')
  }.png`;
  viewport.toBlob((blob) => fileDownload(blob, filename));
}

export default function mainMenu(store) {
  const elements = [{
    id: 'ca1',
    type: 'link',
    symbol: FaFlipboard,
    link: 'CANVAS_SELECTION',
    text: t`Canvas Selection`,
  }];

  const state = store.getState();

  if (state.canvas.rendererType !== CANVAS_TYPES.THREED) {
    elements.push({
      id: 'gl',
      type: 'func',
      symbol: Md3dRotation,
      func: () => {
        const {
          canvasIdent, canvasId, canvasSize, view,
        } = store.getState().canvas;
        const [x, y] = view.map(Math.round);
        // eslint-disable-next-line max-len
        window.location.href = `globe#${canvasIdent},${canvasId},${canvasSize},${x},${y}`;
      },
      text: t`Globe View`,
    });
  }

  elements.push({
    id: 'sc1',
    type: 'func',
    symbol: MdFileDownload,
    func: download,
    text: t`Make Screenshot`,
  },
  { id: 's1', type: 'spacer' },
  );

  elements.push(
    {
      id: 'ann',
      type: 'link',
      symbol: FaBullhorn,
      link: 'ANNOUNCEMENTS',
      reuse: true,
      text: t`Announcements`,
    },
    {
      id: 'st',
      type: 'link',
      symbol: IoIosStats,
      link: 'STATISTICS',
      text: t`Statistics`,
    },
    { id: 's2', type: 'spacer' },
    {
      id: 'set',
      type: 'link',
      symbol: FaCog,
      link: 'SETTINGS',
      text: t`Settings`,
    },
    {
      id: 'he',
      type: 'link',
      symbol: FaQuestion,
      link: 'HELP',
      reuse: true,
      text: t`Help`,
    },
  );

  return elements;
}
