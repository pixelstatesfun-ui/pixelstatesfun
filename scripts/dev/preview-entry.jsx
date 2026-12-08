import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { applyMiddleware, createStore } from 'redux';
import { thunk } from 'redux-thunk';
import { Provider } from '../../src/store/react-redux/index.js';
import InventoryMarket from '../../src/components/windows/InventoryMarket.jsx';

const initialState = {
  user: {
    id: 101,
    name: 'PixelPlayer',
    userlvl: 0,
  },
  gui: {
    style: 'pixelstates',
  },
  windows: {
    showWindows: true,
    windows: [],
    positions: {},
    args: {},
  },
};

function previewReducer(state = initialState, action) {
  if (action.type === 'SET_PREVIEW_STYLE') {
    return {
      ...state,
      gui: {
        ...state.gui,
        style: action.style,
      },
    };
  }
  return state;
}

const store = createStore(previewReducer, applyMiddleware(thunk));

const STYLE_MAP = {
  pixelstates: '/styles/theme-pixelstates.css',
  oriental: '/styles/theme-oriental.css',
  default: null,
};

function PreviewApp() {
  const [styleName, setStyleName] = useState('pixelstates');

  useEffect(() => {
    store.dispatch({ type: 'SET_PREVIEW_STYLE', style: styleName });
    const link = document.getElementById('preview-theme-css');
    if (link) {
      if (STYLE_MAP[styleName]) {
        link.href = STYLE_MAP[styleName];
        link.disabled = false;
      } else {
        link.disabled = true;
      }
    }
  }, [styleName]);

  return (
    <Provider store={store}>
      <div
        className="window INVENTORY_MARKET show fullscreen"
        style={{
          left: 0,
          top: 0,
          width: '100%',
          height: '100%',
          zIndex: 5,
        }}
      >
        <div className="win-topbar">
          <span className="win-title">Envanter &amp; Pazar · Oyunlar</span>
          <select
            aria-label="Theme"
            value={styleName}
            onChange={(e) => setStyleName(e.currentTarget.value)}
            style={{
              height: '28px',
              padding: '0 8px',
              fontSize: '12px',
              borderRadius: '8px',
              marginRight: '4px',
            }}
          >
            <option value="pixelstates">PixelStates</option>
            <option value="oriental">Oriental</option>
            <option value="default">Default</option>
          </select>
        </div>
        <div className="win-content">
          <InventoryMarket />
        </div>
      </div>
    </Provider>
  );
}

window.ssv = { lang: 'tr' };
document.documentElement.lang = 'tr';

const root = document.getElementById('app');
if (root) {
  render(<PreviewApp />, root);
}
