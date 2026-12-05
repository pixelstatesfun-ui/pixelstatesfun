"use strict";
(self["webpackChunkpixelstates"] = self["webpackChunkpixelstates"] || []).push([["modtools"],{

/***/ "./src/components/Admintools.jsx":
/*!***************************************!*\
  !*** ./src/components/Admintools.jsx ***!
  \***************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var preact__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! preact */ "./node_modules/preact/dist/preact.module.js");
/* harmony import */ var preact_compat__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! preact/compat */ "./node_modules/preact/compat/dist/compat.module.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var _DeleteList_jsx__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ./DeleteList.jsx */ "./src/components/DeleteList.jsx");
/* harmony import */ var _utils_utag_js__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! ../utils/utag.js */ "./src/utils/utag.js");
/* harmony import */ var _core_constants_js__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(/*! ../core/constants.js */ "./src/core/constants.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/*
 * Admintools
 */









async function submitTextAction(action, text, callback) {
  const data = new FormData();
  data.append('textaction', action);
  data.append('text', text);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_5__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  callback(await resp.text());
}
async function getModList(callback) {
  const data = new FormData();
  data.append('modlist', true);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_5__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  if (resp.ok) {
    callback(await resp.json());
  } else {
    callback([]);
  }
}
async function submitRemMod(userId, callback) {
  const data = new FormData();
  data.append('remmod', userId);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_5__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  callback(resp.ok, await resp.text());
}
async function submitMakeMod(userName, userlvl, callback) {
  const data = new FormData();
  data.append('makemod', userName);
  data.append('userlvl', userlvl);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_5__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  if (resp.ok) {
    callback(await resp.json());
  } else {
    callback(await resp.text());
  }
}
async function submitQuickAction(action, callback) {
  const data = new FormData();
  data.append('quickaction', action);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_5__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  callback(await resp.text());
}
async function getGameState(callback) {
  const data = new FormData();
  data.append('gamestate', true);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_5__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  if (resp.ok) {
    callback(await resp.json());
  } else {
    callback({});
  }
}
function Admintools() {
  const [textAction, selectTextAction] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('iidtoip');
  const [modName, selectModName] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [modType, selectModType] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(_core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.MOD);
  const [txtval, setTxtval] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [resp, setResp] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [modlist, setModList] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({});
  const [gameState, setGameState] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([]);
  const [submitting, setSubmitting] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    getModList(mods => setModList(mods));
  }, []);
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    getGameState(stats => setGameState(stats));
  }, []);
  const reqQuickAction = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(action => () => {
    if (submitting) return;
    setSubmitting(true);
    submitQuickAction(action, ret => {
      setResp(ret);
      setSubmitting(false);
    });
  }, [submitting]);
  const promoteUser = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
    if (submitting) return;
    setSubmitting(true);
    submitMakeMod(modName, modType, ret => {
      if (typeof ret === 'string') {
        setResp(ret);
      } else {
        const [id, name, syncWarning] = ret;
        setResp(`Made ${name} mod successfully.${syncWarning ? ` ${syncWarning}` : ''}`);
        const newModList = {};
        /* make sure new mod is not in any other list already */
        Object.keys(modlist).forEach(lvl => {
          newModList[lvl] = modlist[lvl].filter(modl => modl[0] !== id);
        });
        newModList[modType] = [...(newModList[modType] || []), ret];
        setModList(newModList);
      }
      setSubmitting(false);
    });
  }, [submitting, modType, modName, modlist]);
  const demoteUser = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(id => {
    if (submitting) return;
    setSubmitting(true);
    submitRemMod(id, (success, ret) => {
      if (success) {
        const newModList = {};
        Object.keys(modlist).forEach(userlvl => {
          newModList[userlvl] = modlist[userlvl].filter(modl => modl[0] !== id);
        });
        setModList(newModList);
      }
      setSubmitting(false);
      setResp(ret);
    });
  }, [submitting, modlist]);
  const userlvl = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.useSelector)(state => state.user.userlvl);
  if (userlvl < _core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.ADMIN) {
    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("div", {
      className: "content",
      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("h1", {
        children: "\u0130zin Yok"
      })
    });
  }
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("div", {
    className: "content",
    children: [resp && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("div", {
      className: "respbox",
      children: [resp.split('\n').map(line => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
        children: line
      }, line.slice(0, 3))), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("span", {
        role: "button",
        tabIndex: -1,
        className: "modallink",
        onClick: () => setResp(null),
        children: "Kapat"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("div", {
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("h3", {
        children: "IP Eylemleri"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
          children: "IP'ler ile bir \u015Feyler yap (sat\u0131r ba\u015F\u0131 bir IP)"
        })
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("select", {
        value: textAction,
        onChange: e => {
          const sel = e.target;
          selectTextAction(sel.options[sel.selectedIndex].value);
        },
        children: ['iidtoip', 'iptoiid', 'markusersashacked', 'announce'].map(opt => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("option", {
          value: opt,
          children: opt
        }, opt))
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("textarea", {
        rows: "15",
        cols: "25",
        value: txtval,
        onChange: e => setTxtval(e.target.value)
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        onClick: () => {
          if (submitting) return;
          setSubmitting(true);
          submitTextAction(textAction, txtval, ret => {
            setSubmitting(false);
            setTxtval(ret);
          });
        },
        children: submitting ? '...' : "G\xF6nder"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("div", {
        className: "modaldivider"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("h3", {
        children: "H\u0131zl\u0131 Eylemler"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        onClick: reqQuickAction('resetcaptchas'),
        children: submitting ? '...' : "Reset Verification for ALL Users"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        onClick: reqQuickAction('summonbonusvoid'),
        children: submitting ? '...' : "Summon Bonus Void"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {}), gameState.needVerification ? (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        onClick: () => {
          reqQuickAction('disableverify')();
          setGameState({
            ...gameState,
            needVerification: false
          });
        },
        children: submitting ? '...' : "Pixel Atmak i\xE7in Do\u011Frulama gerektirmeyi b\u0131rak"
      }, "disableverify") : (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        onClick: () => {
          reqQuickAction('enableverify')();
          setGameState({
            ...gameState,
            needVerification: true
          });
        },
        children: submitting ? '...' : "Piksel Atmak i\xE7in Do\u011Frulama Gerektir"
      }, "enableverify"), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {}), gameState.malwareCheck ? (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        onClick: () => {
          reqQuickAction('disablemalware')();
          setGameState({
            ...gameState,
            malwareCheck: false
          });
        },
        children: submitting ? '...' : "K\xF6t\xFC ama\xE7l\u0131 yaz\u0131l\u0131m i\xE7in taramay\u0131 durdur"
      }, "disablemalware") : (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        onClick: () => {
          reqQuickAction('enablemalware')();
          setGameState({
            ...gameState,
            malwareCheck: true
          });
        },
        children: submitting ? '...' : "K\xF6t\xFC ama\xE7l\u0131 yaz\u0131l\u0131m i\xE7in tarama ba\u015Flat"
      }, "enablemalware"), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("div", {
        className: "modaldivider"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("h3", {
        children: "Moderat\xF6rleri Y\xF6net"
      }), modlist[_core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.MOD]?.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
          children: "Moderat\xF6r\xFC Kald\u0131r"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)(_DeleteList_jsx__WEBPACK_IMPORTED_MODULE_4__["default"], {
          list: modlist[_core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.MOD],
          callback: demoteUser,
          enabled: !submitting,
          joinident: true
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {})]
      }, "mmod"), modlist[_core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.TRIALMOD]?.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
          children: "Remove Trial Mod"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)(_DeleteList_jsx__WEBPACK_IMPORTED_MODULE_4__["default"], {
          list: modlist[_core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.TRIALMOD],
          callback: demoteUser,
          enabled: !submitting,
          joinident: true
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {})]
      }, "mtrial"), modlist[_core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.JANNY]?.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
          children: "Janny'i Kald\u0131r"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)(_DeleteList_jsx__WEBPACK_IMPORTED_MODULE_4__["default"], {
          list: modlist[_core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.JANNY],
          callback: demoteUser,
          enabled: !submitting,
          joinident: true
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {})]
      }, "mjan"), modlist[_core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.CLEANER]?.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
          children: "Temizlik\xE7iyi Kald\u0131r"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)(_DeleteList_jsx__WEBPACK_IMPORTED_MODULE_4__["default"], {
          list: modlist[_core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.CLEANER],
          callback: demoteUser,
          enabled: !submitting,
          joinident: true
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {})]
      }, "mcln"), modlist[_core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.CHATMOD]?.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
          children: "Sohbet Moderat\xF6r\xFCn\xFC Kald\u0131r"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)(_DeleteList_jsx__WEBPACK_IMPORTED_MODULE_4__["default"], {
          list: modlist[_core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.CHATMOD],
          callback: demoteUser,
          enabled: !submitting,
          joinident: true
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {})]
      }, "mcmd"), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
        children: "Yeni moderat\xF6r ata"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
        children: ["Yeni moderat\xF6r\xFCn ad\u0131n\u0131 gir", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
          value: modName,
          style: {
            display: 'inline-block',
            width: '100%',
            maxWidth: '20em'
          },
          type: "text",
          placeholder: "Kullan\u0131c\u0131 Ad\u0131",
          onChange: evt => {
            const co = evt.target.value.trim();
            selectModName(co);
          }
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
        children: ["Moderat\xF6r t\xFCr\xFC", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("select", {
          value: modType,
          onChange: e => {
            const sel = e.target;
            selectModType(parseInt(sel.options[sel.selectedIndex].value, 10));
          },
          children: ['MOD', 'TRIALMOD', 'JANNY', 'CLEANER', 'CHATMOD'].map(opt => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("option", {
            value: _core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL[opt],
            children: opt === 'TRIALMOD' ? "Trial Mod" : opt
          }, opt))
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
        children: (() => {
          switch (modType) {
            case _core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.MOD:
              return "Moderat\xF6rler t\xFCm tuvale eri\u015Febilirler, kullan\u0131c\u0131lar\u0131 izleyebilir ve IID ara\xE7lar\u0131n\u0131 kullanabilirler.";
            case _core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.TRIALMOD:
              return "Trial Mod: masked IPs; no wipe/captcha/rename/IID bans.";
            case _core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.JANNY:
              return "Janny'ler b\xF6lgeyi geri alabilmekte ve koruma alt\u0131na alabilmektedir ancak kullan\u0131c\u0131lar\u0131 izleyemez ve yasaklayamazlar.";
            case _core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.CLEANER:
              return "Temizlik\xE7iler bekleme s\xFCresi olmadan bo\u015F renkleri kullanabilmektedir.";
            default:
              return null;
          }
        })()
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        onClick: promoteUser,
        children: submitting ? '...' : "G\xF6nder"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("br", {})]
    })]
  });
}
/* harmony default export */ __webpack_exports__["default"] = ((0,preact_compat__WEBPACK_IMPORTED_MODULE_2__.memo)(Admintools));

/***/ }),

/***/ "./src/components/Canvastools.jsx":
/*!****************************************!*\
  !*** ./src/components/Canvastools.jsx ***!
  \****************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var preact__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! preact */ "./node_modules/preact/dist/preact.module.js");
/* harmony import */ var preact_compat__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! preact/compat */ "./node_modules/preact/compat/dist/compat.module.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var _hooks_interval_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ./hooks/interval.js */ "./src/components/hooks/interval.js");
/* harmony import */ var _HistorySelect_jsx__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! ./HistorySelect.jsx */ "./src/components/HistorySelect.jsx");
/* harmony import */ var _core_utils_js__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(/*! ../core/utils.js */ "./src/core/utils.js");
/* harmony import */ var _ui_templateLoader_js__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(/*! ../ui/templateLoader.js */ "./preview-tmp/mock-templateLoader.js");
/* harmony import */ var _utils_utag_js__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(/*! ../utils/utag.js */ "./src/utils/utag.js");
/* harmony import */ var _store_actions_index_js__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(/*! ../store/actions/index.js */ "./src/store/actions/index.js");
/* harmony import */ var _core_constants_js__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(/*! ../core/constants.js */ "./src/core/constants.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/*
 * ModCanvastools
 */













const keptState = {
  coords: '',
  tlcoords: '',
  brcoords: '',
  pasteColorTopLeft: '',
  pasteColorBottomRight: '',
  tlrcoords: '',
  brrcoords: '',
  tlccoords: '',
  brccoords: ''
};
async function submitImageAction(action, canvas, coords, callback) {
  const data = new FormData();
  const fileSel = document.getElementById('imgfile');
  const file = !fileSel.files || !fileSel.files[0] ? null : fileSel.files[0];
  data.append('imageaction', action);
  data.append('image', file);
  data.append('canvasid', canvas);
  data.append('coords', coords);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_8__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  callback(await resp.text());
}
async function submitPasteColor(canvas, topLeft, bottomRight, colorIndex) {
  const data = new FormData();
  data.append('pastecolor', true);
  data.append('canvasid', canvas);
  data.append('ulcoor', topLeft);
  data.append('brcoor', bottomRight);
  data.append('colorindex', colorIndex);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_8__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  const message = await resp.text();
  if (!resp.ok) {
    throw new Error(message);
  }
  return message;
}
async function submitProtAction(action, canvas, tlcoords, brcoords, callback) {
  const data = new FormData();
  data.append('protaction', action);
  data.append('canvasid', canvas);
  data.append('ulcoor', tlcoords);
  data.append('brcoor', brcoords);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_8__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  callback(await resp.text());
}
async function submitRollback(date, time, canvas, topLeft, bottomRight, callback) {
  const data = new FormData();
  data.append('rollbackdate', date);
  data.append('rollbacktime', time);
  data.append('canvasid', canvas);
  data.append('ulcoor', topLeft);
  data.append('brcoor', bottomRight);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_8__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  callback(await resp.text());
}
async function submitCanvasCleaner(action, canvas, tlcoords, brcoords, templateColors, callback) {
  const data = new FormData();
  data.append('cleaneraction', action);
  data.append('canvasid', canvas);
  data.append('ulcoor', tlcoords);
  data.append('brcoor', brcoords);
  if (templateColors) {
    data.append('templatecolors', templateColors);
  }
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_8__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  callback(await resp.text());
}
function encodeBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
async function createTemplateMask(canvasId, topLeft, bottomRight, templateList, palette) {
  if (!topLeft || !bottomRight || !palette?.rgb) {
    throw new Error('Select valid coordinates and load a canvas palette.');
  }
  const [x, y] = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_6__.coordsFromString)(topLeft) || [];
  const [u, v] = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_6__.coordsFromString)(bottomRight) || [];
  if (![x, y, u, v].every(Number.isInteger) || x > u || y > v) {
    throw new Error('Enter a valid top-left and bottom-right coordinate.');
  }
  const width = u - x + 1;
  const height = v - y + 1;
  if (width * height > 100000) {
    throw new Error('Template cleanup is limited to 100,000 pixels per run.');
  }
  await _ui_templateLoader_js__WEBPACK_IMPORTED_MODULE_7__["default"].loadAllMissing();
  const mask = new Uint8Array(width * height);
  const colorIndices = new Map();
  for (let i = 0; i < palette.rgb.length; i += 3) {
    const rgb = `${palette.rgb[i]},${palette.rgb[i + 1]},${palette.rgb[i + 2]}`;
    colorIndices.set(rgb, i / 3 + 1);
  }
  for (const template of templateList) {
    if (!template.enabled || String(template.canvasId) !== String(canvasId)) {
      continue;
    }
    const image = _ui_templateLoader_js__WEBPACK_IMPORTED_MODULE_7__["default"].getTemplateSync(template.imageId);
    if (!image) continue;
    const left = Math.max(x, template.x);
    const top = Math.max(y, template.y);
    const right = Math.min(u + 1, template.x + template.width);
    const bottom = Math.min(v + 1, template.y + template.height);
    if (left >= right || top >= bottom) continue;
    const imageData = image.getContext('2d').getImageData(left - template.x, top - template.y, right - left, bottom - top);
    for (let py = top; py < bottom; py += 1) {
      for (let px = left; px < right; px += 1) {
        const target = (py - y) * width + px - x;
        if (mask[target]) continue;
        const source = ((py - top) * (right - left) + px - left) * 4;
        if (imageData.data[source + 3] <= 200) continue;
        const rgb = [imageData.data[source], imageData.data[source + 1], imageData.data[source + 2]].join(',');
        const color = colorIndices.get(rgb);
        if (color > 1) mask[target] = color;
      }
    }
  }
  if (!mask.some(color => color)) {
    throw new Error('No enabled template pixels overlap the selected area.');
  }
  return encodeBase64(mask);
}
async function getCleanerStats(callback) {
  const data = new FormData();
  data.append('cleanerstat', true);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_8__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  if (resp.ok) {
    callback(await resp.json());
  } else {
    callback({});
  }
}
async function getCleanerCancel(callback) {
  const data = new FormData();
  data.append('cleanercancel', true);
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_8__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  if (resp.ok) {
    callback(await resp.text());
  } else {
    callback('');
  }
}
function ModCanvastools() {
  const [imageAction, selectImageAction] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('build');
  const [pasteColorIndex, setPasteColorIndex] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [cleanAction, selectCleanAction] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('spare');
  const [cleanUsingTemplate, setCleanUsingTemplate] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [protAction, selectProtAction] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('protect');
  const [resp, setResp] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [cleanerstats, setCleanerStats] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({});
  const [submitting, setSubmitting] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [userlvl, canvasId, canvases, templateList, palette, selectedColor, historicalDate, historicalTime] = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.useSelector)(state => [state.user.userlvl, state.canvas.canvasId, state.canvas.canvases, state.templates.list, state.canvas.palette, state.canvas.selectedColor, state.canvas.historicalDate, state.canvas.historicalTime], _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.shallowEqual);
  const dispatch = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.useDispatch)();
  let descAction;
  switch (imageAction) {
    case 'build':
      descAction = "Resmi tuvalde in\u015Fa et.";
      break;
    case 'rollback':
      descAction = "Restore this area of the canvas from history.";
      break;
    case 'protect':
      descAction = "Resim in\u015Fa et ve koruma alt\u0131na al.";
      break;
    case 'wipe':
      // eslint-disable-next-line max-len
      descAction = "Build image using all canvas colors, including OSM/background colors; nearby shades are matched to the closest palette color.";
      break;
    case 'pastecolor':
      descAction = "Fill the selected area with one palette color.";
      break;
    default:
    // nothing
  }
  let descCleanAction;
  switch (cleanUsingTemplate ? 'template' : cleanAction) {
    case 'spare':
      // eslint-disable-next-line max-len
      descCleanAction = "Dokunulmam\u0131\u015F pikseller ile \xE7evrili yaln\u0131z pikselleri temizle";
      break;
    case 'spareext':
      // eslint-disable-next-line max-len
      descCleanAction = "Dokunulmam\u0131\u015F pikseller veya bir di\u011Fer piksel ile \xE7evrili pikselleri temizle";
      break;
    case 'spareextu':
      // eslint-disable-next-line max-len
      descCleanAction = "Farkl\u0131 tek bir renkle veya dokunulmam\u0131\u015F pikseller ile \xE7evrili olan pikselleri temizle (DOKUNULLMAMI\u015E P\u0130KSELLERE \u0130Z\u0130N VEREN TUVALLERDE FAZLA AGRES\u0130FT\u0130R (iki t\xFCr bekleme s\xFCresi olanlarda)!)";
      break;
    case 'makenull':
      // eslint-disable-next-line max-len
      descCleanAction = "Bir b\xF6lgedeki b\xFCt\xFCn pikselleri 0'a \xE7evir. (BUNU ZATEN \xC7O\u011EUNLUKLA 0 OLMAYAN B\u0130R B\xD6LGEDE YAPMAMALISIN)";
      break;
    case 'template':
      // eslint-disable-next-line max-len
      descCleanAction = "Replace mismatched set pixels with enabled template colors. Empty pixels are left untouched.";
      break;
    default:
    // nothing
  }
  (0,_hooks_interval_js__WEBPACK_IMPORTED_MODULE_4__["default"])(() => {
    getCleanerStats(stats => setCleanerStats(stats));
  }, 10000);
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    if (userlvl < _core_constants_js__WEBPACK_IMPORTED_MODULE_10__.USERLVL.MOD && imageAction !== 'rollback') {
      selectImageAction('rollback');
    }
  }, [imageAction, userlvl]);
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    setPasteColorIndex(null);
  }, [canvasId]);
  if (userlvl < _core_constants_js__WEBPACK_IMPORTED_MODULE_10__.USERLVL.JANNY) {
    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("div", {
      className: "content",
      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("h1", {
        children: "\u0130zin Yok"
      })
    });
  }
  const cleanerStatusString = !cleanerstats.running ? "Durum: \xC7al\u0131\u015Fm\u0131yor" // eslint-disable-next-line max-len
  : `Status: ${cleanerstats.method} from ${cleanerstats.tl} to ${cleanerstats.br} on canvas ${canvases[cleanerstats.canvasId].ident} to ${cleanerstats.percent} done`;
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("div", {
    className: "content",
    children: [resp && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("div", {
      className: "respbox",
      children: [resp.split('\n').map(line => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("p", {
        children: line
      }, line.slice(0, 3))), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("span", {
        role: "button",
        tabIndex: -1,
        className: "modallink",
        onClick: () => setResp(null),
        children: "Kapat"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("p", {
      children: ["Tuval Se\xE7", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("select", {
        value: canvasId,
        onChange: e => {
          const sel = e.target;
          dispatch((0,_store_actions_index_js__WEBPACK_IMPORTED_MODULE_9__.selectCanvas)(sel.options[sel.selectedIndex].value));
        },
        children: Object.keys(canvases).filter(c => !canvases[c].v).map(canvas => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("option", {
          value: canvas,
          children: canvases[canvas].title
        }, canvas))
      })]
    }), userlvl >= _core_constants_js__WEBPACK_IMPORTED_MODULE_10__.USERLVL.JANNY && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("div", {
        className: "modaldivider"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("h3", {
        children: "Resim Y\xFCkle"
      }), userlvl >= _core_constants_js__WEBPACK_IMPORTED_MODULE_10__.USERLVL.MOD && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("p", {
        children: "Tuvale Resim Y\xFCkle"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("select", {
        value: imageAction,
        onChange: e => {
          const sel = e.target;
          selectImageAction(sel.options[sel.selectedIndex].value);
        },
        children: [...(userlvl >= _core_constants_js__WEBPACK_IMPORTED_MODULE_10__.USERLVL.MOD ? ['build', 'protect', 'wipe', 'pastecolor'] : []), 'rollback'].map(opt => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("option", {
          value: opt,
          children: opt === 'pastecolor' ? 'PasteColor' : opt
        }, opt))
      }), imageAction !== 'rollback' && imageAction !== 'pastecolor' && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("p", {
        children: ["Dosya", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("input", {
          type: "file",
          name: "image",
          id: "imgfile"
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("p", {
        children: descAction
      }), imageAction === 'pastecolor' && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)(preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.Fragment, {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("p", {
          children: "Color palette"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("div", {
          role: "group",
          "aria-label": "Color palette",
          style: {
            display: 'flex',
            flexWrap: 'wrap',
            gap: '4px'
          },
          children: palette.colors.slice(1).map((color, index) => {
            const colorIndex = index + 1;
            const isSelected = colorIndex === (pasteColorIndex ?? (selectedColor > 0 ? selectedColor : 1));
            return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("button", {
              type: "button",
              "aria-label": `Color ${colorIndex}`,
              "aria-pressed": isSelected,
              title: `Color ${colorIndex}`,
              onClick: () => setPasteColorIndex(colorIndex),
              style: {
                width: '24px',
                height: '24px',
                padding: 0,
                backgroundColor: color,
                border: isSelected ? '2px solid currentColor' : '1px solid #888',
                cursor: 'pointer'
              }
            }, `${color}-${colorIndex}`);
          })
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("p", {
          children: ["Sol \xFCst k\xF6\u015Fe", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("input", {
            defaultValue: keptState.pasteColorTopLeft,
            style: {
              display: 'inline-block',
              width: '100%',
              maxWidth: '15em'
            },
            type: "text",
            placeholder: "X_Y or URL",
            onChange: evt => {
              let coords = evt.target.value.trim();
              const parsed = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_6__.coordsFromString)(coords);
              if (parsed) {
                coords = parsed.join('_');
                evt.target.value = coords;
              }
              keptState.pasteColorTopLeft = coords;
            }
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("p", {
          children: ["Sa\u011F alt k\xF6\u015Fe", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("input", {
            defaultValue: keptState.pasteColorBottomRight,
            style: {
              display: 'inline-block',
              width: '100%',
              maxWidth: '15em'
            },
            type: "text",
            placeholder: "X_Y or URL",
            onChange: evt => {
              let coords = evt.target.value.trim();
              const parsed = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_6__.coordsFromString)(coords);
              if (parsed) {
                coords = parsed.join('_');
                evt.target.value = coords;
              }
              keptState.pasteColorBottomRight = coords;
            }
          })]
        })]
      }), imageAction === 'rollback' && window.ssv?.backupurl && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)(preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.Fragment, {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)(_HistorySelect_jsx__WEBPACK_IMPORTED_MODULE_5__["default"], {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("p", {
          children: ["Sol \xFCst k\xF6\u015Fe", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("input", {
            defaultValue: keptState.tlrcoords,
            style: {
              display: 'inline-block',
              width: '100%',
              maxWidth: '15em'
            },
            type: "text",
            placeholder: "X_Y or URL",
            onChange: evt => {
              let coords = evt.target.value.trim();
              const parsed = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_6__.coordsFromString)(coords);
              if (parsed) {
                coords = parsed.join('_');
                evt.target.value = coords;
              }
              keptState.tlrcoords = coords;
            }
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("p", {
          children: ["Sa\u011F alt k\xF6\u015Fe", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("input", {
            defaultValue: keptState.brrcoords,
            style: {
              display: 'inline-block',
              width: '100%',
              maxWidth: '15em'
            },
            type: "text",
            placeholder: "X_Y or URL",
            onChange: evt => {
              let coords = evt.target.value.trim();
              const parsed = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_6__.coordsFromString)(coords);
              if (parsed) {
                coords = parsed.join('_');
                evt.target.value = coords;
              }
              keptState.brrcoords = coords;
            }
          })]
        })]
      }), imageAction === 'rollback' && !window.ssv?.backupurl && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("p", {
        className: "warn",
        children: "No history backups are configured; rollback is unavailable."
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("p", {
        children: imageAction !== 'rollback' && imageAction !== 'pastecolor' && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)(preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.Fragment, {
          children: ["Kordinatlar:", "\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("input", {
            defaultValue: keptState.coords,
            style: {
              display: 'inline-block',
              width: '100%',
              maxWidth: '15em'
            },
            type: "text",
            placeholder: "X_Y or URL",
            onChange: evt => {
              let co = evt.target.value.trim();
              co = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_6__.coordsFromString)(co);
              if (co) {
                co = co.join('_');
                evt.target.value = co;
              }
              keptState.coords = co;
            }
          })]
        })
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("button", {
        type: "button",
        disabled: submitting || imageAction === 'rollback' && !window.ssv?.backupurl,
        onClick: () => {
          if (submitting || imageAction === 'rollback' && !window.ssv?.backupurl) {
            return;
          }
          setSubmitting(true);
          if (imageAction === 'rollback') {
            submitRollback(historicalDate, historicalTime, canvasId, keptState.tlrcoords, keptState.brrcoords, ret => {
              setSubmitting(false);
              setResp(ret);
            }).catch(error => {
              setSubmitting(false);
              setResp(error.message);
            });
          } else if (imageAction === 'pastecolor') {
            const colorIndex = pasteColorIndex ?? (selectedColor > 0 ? selectedColor : 1);
            submitPasteColor(canvasId, keptState.pasteColorTopLeft, keptState.pasteColorBottomRight, colorIndex).then(message => {
              setResp(message);
            }).catch(error => {
              setResp(error.message);
            }).finally(() => {
              setSubmitting(false);
            });
          } else {
            submitImageAction(imageAction, canvasId, keptState.coords, ret => {
              setSubmitting(false);
              setResp(ret);
            });
          }
        },
        children: submitting ? '...' : "G\xF6nder"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("br", {})]
    }, "imgup"), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("div", {
      className: "modaldivider"
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("h3", {
      children: "Piksel Korumas\u0131"
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("p", {
      children: // eslint-disable-next-line max-len
      "Alanlar\u0131 korumaya ayarla (e\u011Fer daha hassas kontrole ihtiyac\u0131n varsa, resim y\xFCklemeyle ve alfa katmanlar\u0131yla korumay\u0131 kullan)"
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("select", {
      value: protAction,
      onChange: e => {
        const sel = e.target;
        selectProtAction(sel.options[sel.selectedIndex].value);
      },
      children: ['protect', 'unprotect'].map(opt => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("option", {
        value: opt,
        children: opt
      }, opt))
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("p", {
      children: ["Sol \xFCst k\xF6\u015Fe", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("input", {
        defaultValue: keptState.tlcoords,
        style: {
          display: 'inline-block',
          width: '100%',
          maxWidth: '15em'
        },
        type: "text",
        placeholder: "X_Y or URL",
        onChange: evt => {
          let co = evt.target.value.trim();
          co = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_6__.coordsFromString)(co);
          if (co) {
            co = co.join('_');
            evt.target.value = co;
          }
          keptState.tlcoords = co;
        }
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("p", {
      children: ["Sa\u011F alt k\xF6\u015Fe", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("input", {
        defaultValue: keptState.brcoords,
        style: {
          display: 'inline-block',
          width: '100%',
          maxWidth: '15em'
        },
        type: "text",
        placeholder: "X_Y or URL",
        onChange: evt => {
          let co = evt.target.value.trim();
          co = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_6__.coordsFromString)(co);
          if (co) {
            co = co.join('_');
            evt.target.value = co;
          }
          keptState.brcoords = co;
        }
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("button", {
      type: "button",
      onClick: () => {
        if (submitting) {
          return;
        }
        setSubmitting(true);
        submitProtAction(protAction, canvasId, keptState.tlcoords, keptState.brcoords, ret => {
          setSubmitting(false);
          setResp(ret);
        });
      },
      children: submitting ? '...' : "G\xF6nder"
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("br", {}), userlvl >= _core_constants_js__WEBPACK_IMPORTED_MODULE_10__.USERLVL.MOD && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("div", {
        className: "modaldivider"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("h3", {
        children: "Tuval Temizleyicisi"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("p", {
        children: "B\xFCy\xFCk tuval alanlar\u0131ndaki \xE7\xF6pleri temizlemek i\xE7in filtre uygula."
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("select", {
        value: cleanAction,
        disabled: cleanUsingTemplate,
        onChange: e => {
          const sel = e.target;
          selectCleanAction(sel.options[sel.selectedIndex].value);
        },
        children: ['spare', 'spareext', 'spareextu', 'makenull'].map(opt => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("option", {
          value: opt,
          children: opt
        }, opt))
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("p", {
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("label", {
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("input", {
            type: "checkbox",
            checked: cleanUsingTemplate,
            onChange: evt => setCleanUsingTemplate(evt.target.checked)
          }), "Fix pixels using enabled template colors"]
        })
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("p", {
        children: descCleanAction
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("p", {
        style: {
          fontWeight: 'bold'
        },
        children: cleanerStatusString
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("p", {
        children: ["Sol \xFCst k\xF6\u015Fe", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("input", {
          defaultValue: keptState.tlccoords,
          style: {
            display: 'inline-block',
            width: '100%',
            maxWidth: '15em'
          },
          type: "text",
          placeholder: "X_Y or URL",
          onChange: evt => {
            let co = evt.target.value.trim();
            co = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_6__.coordsFromString)(co);
            if (co) {
              co = co.join('_');
              evt.target.value = co;
            }
            keptState.tlccoords = co;
          }
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsxs)("p", {
        children: ["Sa\u011F alt k\xF6\u015Fe", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("input", {
          defaultValue: keptState.brccoords,
          style: {
            display: 'inline-block',
            width: '100%',
            maxWidth: '15em'
          },
          type: "text",
          placeholder: "X_Y or URL",
          onChange: evt => {
            let co = evt.target.value.trim();
            co = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_6__.coordsFromString)(co);
            if (co) {
              co = co.join('_');
              evt.target.value = co;
            }
            keptState.brccoords = co;
          }
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("button", {
        type: "button",
        onClick: () => {
          if (submitting) {
            return;
          }
          setSubmitting(true);
          (async () => {
            try {
              const selectedMethod = cleanUsingTemplate ? 'template' : cleanAction;
              const templateColors = cleanUsingTemplate ? await createTemplateMask(canvasId, keptState.tlccoords, keptState.brccoords, templateList, palette) : '';
              await submitCanvasCleaner(selectedMethod, canvasId, keptState.tlccoords, keptState.brccoords, templateColors, ret => {
                setCleanerStats({
                  running: true,
                  percent: 'N/A',
                  method: selectedMethod,
                  tl: keptState.tlccoords,
                  br: keptState.brccoords,
                  canvasId
                });
                setResp(ret);
              });
            } catch (error) {
              setResp(error.message);
            } finally {
              setSubmitting(false);
            }
          })();
        },
        children: submitting ? '...' : "G\xF6nder"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_11__.jsx)("button", {
        type: "button",
        onClick: () => {
          if (submitting) {
            return;
          }
          setSubmitting(true);
          getCleanerCancel(ret => {
            setCleanerStats({});
            setSubmitting(false);
            setResp(ret);
          });
        },
        children: submitting ? '...' : "Temizleyiciyi Durdur"
      })]
    }, "cnvcln")]
  });
}
/* harmony default export */ __webpack_exports__["default"] = ((0,preact_compat__WEBPACK_IMPORTED_MODULE_2__.memo)(ModCanvastools));

/***/ }),

/***/ "./src/components/ChaosTools.jsx":
/*!***************************************!*\
  !*** ./src/components/ChaosTools.jsx ***!
  \***************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var preact_compat__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! preact/compat */ "./node_modules/preact/compat/dist/compat.module.js");
/* harmony import */ var _utils_utag_js__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! ../utils/utag.js */ "./src/utils/utag.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var _core_constants_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ../core/constants.js */ "./src/core/constants.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");






function formatRemainingTime(ms) {
  if (!ms || ms <= 0) return '0s';
  const totalSeconds = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds % 3600 / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}
function formatCooldown(milliseconds) {
  const value = Number(milliseconds);
  if (!Number.isFinite(value)) return '0s';
  const seconds = (value / 1000).toFixed(3).replace(/\.?0+$/, '');
  return seconds + 's';
}
function ChaosTools() {
  const userlvl = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.useSelector)(state => state.user.userlvl);
  const [loading, setLoading] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);
  const [submitting, setSubmitting] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [resp, setResp] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);

  // Chaos state from server
  const [chaosState, setChaosState] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({
    active: false,
    userCooldown: 1000,
    vipCooldown: 1000,
    baseCooldown: 500,
    vipBaseCooldown: 500,
    vipPlusCooldown: 900,
    vipPlusPlusCooldown: 800,
    durationMinutes: 30,
    endsAt: null,
    remainingMs: 0
  });

  // Form inputs
  const [vipCd, setVipCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(1000);
  const [userCd, setUserCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(1000);
  const [duration, setDuration] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(30);

  // Advanced options toggle
  const [showAdvanced, setShowAdvanced] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [baseCd, setBaseCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(500);
  const [vipBaseCd, setVipBaseCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(500);
  const [vipPlusCd, setVipPlusCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(900);
  const [vipPlusPlusCd, setVipPlusPlusCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(800);

  // Live timer for remaining time
  const [remainingMs, setRemainingMs] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(0);
  const loadData = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async () => {
    try {
      const data = new FormData();
      data.append('getcooldowninfo', 'true');
      const res = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_2__.api)`/api/modtools`, {
        credentials: 'include',
        method: 'POST',
        body: data
      });
      if (res.ok) {
        const json = await res.json();
        if (json.chaos) {
          setChaosState(json.chaos);
          setBaseCd(json.chaos.baseCooldown ?? 500);
          setVipBaseCd(json.chaos.vipBaseCooldown ?? 500);
          setVipPlusCd(json.chaos.vipPlusCooldown ?? Math.round((json.chaos.vipCooldown ?? 1000) * 0.9));
          setVipPlusPlusCd(json.chaos.vipPlusPlusCooldown ?? Math.round((json.chaos.vipCooldown ?? 1000) * 0.8));
          if (json.chaos.active && json.chaos.endsAt) {
            setRemainingMs(Math.max(0, json.chaos.endsAt - Date.now()));
          } else {
            setRemainingMs(0);
          }
          if (!json.chaos.active) {
            setVipCd(json.chaos.vipCooldown ?? 1000);
            setUserCd(json.chaos.userCooldown ?? 1000);
            setDuration(json.chaos.durationMinutes ?? 30);
          }
        }
      }
    } catch (err) {
      console.error('Failed to load cooldown info:', err);
    } finally {
      setLoading(false);
    }
  }, []);
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    loadData();
  }, [loadData]);

  // Update countdown every second when active
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    if (!chaosState.active || !chaosState.endsAt) {
      return undefined;
    }
    const timer = setInterval(() => {
      const left = Math.max(0, chaosState.endsAt - Date.now());
      setRemainingMs(left);
      if (left <= 0) {
        clearInterval(timer);
        loadData();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [chaosState.active, chaosState.endsAt, loadData]);
  const applyPreset = (u, v, dur) => {
    setUserCd(u);
    setVipCd(v);
    setDuration(dur);
    setVipPlusCd(Math.round(v * 0.9));
    setVipPlusPlusCd(Math.round(v * 0.8));
  };
  const handleStartChaos = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const data = new FormData();
      data.append('startchaos', 'true');
      data.append('usercd', String(userCd));
      data.append('vipcd', String(vipCd));
      data.append('duration', String(duration));
      data.append('basecd', String(baseCd));
      data.append('vipbasecd', String(vipBaseCd));
      data.append('vippluscd', String(vipPlusCd));
      data.append('vippluspluscd', String(vipPlusPlusCd));
      const res = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_2__.api)`/api/modtools`, {
        credentials: 'include',
        method: 'POST',
        body: data
      });
      const text = await res.text();
      setResp(text);
      await loadData();
    } catch (err) {
      setResp(`Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };
  const handleStopChaos = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const data = new FormData();
      data.append('stopchaos', 'true');
      const res = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_2__.api)`/api/modtools`, {
        credentials: 'include',
        method: 'POST',
        body: data
      });
      const text = await res.text();
      setResp(text);
      await loadData();
    } catch (err) {
      setResp(`Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };
  if (userlvl < _core_constants_js__WEBPACK_IMPORTED_MODULE_4__.USERLVL.ADMIN) {
    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("div", {
      className: "content",
      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("h1", {
        children: "\u0130zin Yok"
      })
    });
  }
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
    className: "content margin-container",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("h3", {
      children: [" ", "Chaos Event"]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
      children: "Manage Chaos Event with reduced pixel cooldowns across all canvases."
    }), resp && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
      className: "respbox",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
        children: resp
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
        role: "button",
        tabIndex: -1,
        className: "modallink",
        onClick: () => setResp(null),
        children: "Kapat"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
      style: {
        padding: '10px 14px',
        margin: '12px 0',
        backgroundColor: chaosState.active ? 'rgba(76, 175, 80, 0.15)' : 'rgba(128, 128, 128, 0.15)',
        border: `1px solid ${chaosState.active ? '#4CAF50' : '#888'}`,
        borderRadius: '4px'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("h4", {
        style: {
          margin: '0 0 8px 0'
        },
        children: ["Event Status", ":\xA0", chaosState.active ? (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
          style: {
            color: '#4CAF50',
            fontWeight: 'bold'
          },
          children: "Active"
        }) : (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
          style: {
            color: '#888',
            fontWeight: 'bold'
          },
          children: "Inactive"
        })]
      }), chaosState.active ? (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
          style: {
            margin: '4px 0'
          },
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
            children: ["Time Remaining", ":"]
          }), "\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
            style: {
              fontSize: '1.15em',
              fontWeight: 'bold',
              color: '#FF9800'
            },
            children: formatRemainingTime(remainingMs)
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
          style: {
            margin: '4px 0'
          },
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
            children: ["Prince (VIP) Base Cooldown", ":"]
          }), "\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
            children: formatCooldown(chaosState.vipCooldown)
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
          style: {
            margin: '4px 0'
          },
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
            children: ["Regular Users Occupied Pixel Cooldown", ":"]
          }), "\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
            children: formatCooldown(chaosState.userCooldown)
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
          style: {
            margin: '4px 0',
            fontSize: '0.9em',
            color: '#aaa'
          },
          children: ["Blank Pixel Cooldowns", ": ", formatCooldown(chaosState.baseCooldown), ' / VIP ', formatCooldown(chaosState.vipBaseCooldown)]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("div", {
          style: {
            marginTop: '12px'
          },
          children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("button", {
            type: "button",
            style: {
              backgroundColor: '#f44336',
              color: '#fff',
              padding: '6px 14px'
            },
            disabled: submitting,
            onClick: handleStopChaos,
            children: submitting ? '...' : ` ${"Stop Chaos Event"}`
          })
        })]
      }) : (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
        style: {
          margin: 0,
          color: '#aaa'
        },
        children: "Chaos Event is currently turned off. Configure the parameters below and start the event."
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("div", {
      className: "modaldivider"
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("h4", {
      children: [" ", "Launch Chaos Event"]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
      style: {
        margin: '8px 0'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
        children: ["Quick Presets", ":"]
      }), "\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("button", {
        type: "button",
        onClick: () => applyPreset(500, 250, 60),
        style: {
          marginRight: '6px',
          fontSize: '0.9em'
        },
        children: "2x Speed (0.5s / 0.25s VIP, 1h)"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("button", {
        type: "button",
        onClick: () => applyPreset(200, 100, 30),
        style: {
          marginRight: '6px',
          fontSize: '0.9em'
        },
        children: "Chaos (0.2s / 0.1s VIP, 30m)"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("button", {
        type: "button",
        onClick: () => applyPreset(100, 50, 15),
        style: {
          marginRight: '6px',
          fontSize: '0.9em'
        },
        children: "Ultra (0.1s / 0.05s VIP, 15m)"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
      style: {
        margin: '10px 0'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
        style: {
          display: 'block',
          margin: '8px 0'
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
          children: ["Prince (VIP) Base Occupied Pixel Cooldown (ms)", ":"]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
          type: "number",
          min: "0",
          max: "600000",
          step: "10",
          value: vipCd,
          onInput: e => setVipCd(Number(e.currentTarget.value)),
          style: {
            width: '160px',
            marginTop: '4px'
          }
        }), "\xA0ms", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
          style: {
            fontSize: '0.85em',
            color: '#aaa',
            marginLeft: '8px'
          },
          children: ["(", formatCooldown(vipCd), ")"]
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
        style: {
          margin: '4px 0',
          fontSize: '0.85em',
          color: '#888'
        },
        children: ["Chaos applies VIP multipliers to blank and occupied pixels.", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), "Without active Void: Prince 95%, King 90%, Emperor 80%.", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), "During active Void, the configured active Void multipliers apply."]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
        style: {
          display: 'block',
          margin: '8px 0'
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
          children: ["Regular Users Occupied Pixel Cooldown (ms)", ":"]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
          type: "number",
          min: "0",
          max: "600000",
          step: "10",
          value: userCd,
          onInput: e => setUserCd(Number(e.currentTarget.value)),
          style: {
            width: '160px',
            marginTop: '4px'
          }
        }), "\xA0ms", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
          style: {
            fontSize: '0.85em',
            color: '#aaa',
            marginLeft: '8px'
          },
          children: ["(", formatCooldown(userCd), ")"]
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
        style: {
          display: 'block',
          margin: '8px 0'
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
          children: ["Event Duration (minutes)", ":"]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
          type: "number",
          min: "1",
          max: "43200",
          step: "5",
          value: duration,
          onInput: e => setDuration(Number(e.currentTarget.value)),
          style: {
            width: '160px',
            marginTop: '4px'
          }
        }), "\xA0", "minutes"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
        style: {
          margin: '6px 0',
          fontSize: '0.9em'
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
          style: {
            color: '#aaa'
          },
          children: ["Quick duration", ":\xA0"]
        }), [15, 30, 60, 120, 360, 1440].map(d => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("button", {
          type: "button",
          onClick: () => setDuration(d),
          style: {
            marginRight: '4px',
            padding: '2px 8px',
            fontSize: '0.85em',
            fontWeight: duration === d ? 'bold' : 'normal'
          },
          children: d >= 60 ? `${d / 60}h` : `${d}m`
        }, d))]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
      style: {
        margin: '10px 0',
        padding: '10px',
        backgroundColor: 'rgba(0,0,0,0.1)',
        borderRadius: '4px'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("strong", {
        children: "Blank Pixel Cooldowns"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
        style: {
          margin: '4px 0 8px',
          color: '#aaa'
        },
        children: "Blank pixel settings are independent."
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
        style: {
          display: 'block',
          margin: '6px 0'
        },
        children: ["Regular Users Blank Cooldown (ms)", ":", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
          type: "number",
          min: "0",
          max: "600000",
          step: "10",
          value: baseCd,
          onInput: e => setBaseCd(Number(e.currentTarget.value)),
          style: {
            width: '140px'
          }
        }), "\xA0ms\xA0(", formatCooldown(baseCd), ")"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
        style: {
          display: 'block',
          margin: '6px 0'
        },
        children: ["VIP Blank Cooldown (ms)", ":", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
          type: "number",
          min: "0",
          max: "600000",
          step: "10",
          value: vipBaseCd,
          onInput: e => setVipBaseCd(Number(e.currentTarget.value)),
          style: {
            width: '140px'
          }
        }), "\xA0ms\xA0(", formatCooldown(vipBaseCd), ")"]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
      style: {
        margin: '14px 0'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
        role: "button",
        tabIndex: -1,
        className: "modallink",
        onClick: () => setShowAdvanced(!showAdvanced),
        children: showAdvanced ? `▼ ${"Hide Advanced Settings"}` : ` ${"Show Advanced Settings (King, Emperor)"}`
      }), showAdvanced && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
        style: {
          marginTop: '8px',
          padding: '10px',
          backgroundColor: 'rgba(0,0,0,0.1)',
          borderRadius: '4px'
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
          style: {
            display: 'block',
            margin: '6px 0'
          },
          children: ["King (VIP+) Cooldown (ms), defaults to about 90% of VIP cooldown", ":", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
            type: "number",
            min: "0",
            max: "600000",
            placeholder: String(Math.round(vipCd * 0.9)),
            value: vipPlusCd,
            onInput: e => setVipPlusCd(Number(e.currentTarget.value)),
            style: {
              width: '140px'
            }
          }), "\xA0ms", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
            style: {
              fontSize: '0.85em',
              color: '#aaa',
              marginLeft: '8px'
            },
            children: ["(", formatCooldown(vipPlusCd), ")"]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
          style: {
            display: 'block',
            margin: '6px 0'
          },
          children: ["Emperor (VIP++) Cooldown (ms), defaults to about 80% of VIP cooldown", ":", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
            type: "number",
            min: "0",
            max: "600000",
            placeholder: String(Math.round(vipCd * 0.8)),
            value: vipPlusPlusCd,
            onInput: e => setVipPlusPlusCd(Number(e.currentTarget.value)),
            style: {
              width: '140px'
            }
          }), "\xA0ms", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
            style: {
              fontSize: '0.85em',
              color: '#aaa',
              marginLeft: '8px'
            },
            children: ["(", formatCooldown(vipPlusPlusCd), ")"]
          })]
        })]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("div", {
      style: {
        marginTop: '16px'
      },
      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("button", {
        type: "button",
        disabled: submitting || loading || userCd < 0 || vipCd < 0 || duration <= 0,
        onClick: handleStartChaos,
        style: {
          padding: '8px 20px',
          fontSize: '1.05em',
          fontWeight: 'bold'
        },
        children: submitting ? '...' : ` ${"Start Chaos Event"}`
      })
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
      style: {
        fontSize: '0.85em',
        color: '#888'
      },
      children: "When Chaos Event starts, cooldowns change immediately for all online and offline players on all canvases and revert automatically when time expires."
    })]
  });
}
/* harmony default export */ __webpack_exports__["default"] = ((0,preact_compat__WEBPACK_IMPORTED_MODULE_1__.memo)(ChaosTools));

/***/ }),

/***/ "./src/components/CooldownTools.jsx":
/*!******************************************!*\
  !*** ./src/components/CooldownTools.jsx ***!
  \******************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var preact_compat__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! preact/compat */ "./node_modules/preact/compat/dist/compat.module.js");
/* harmony import */ var _utils_utag_js__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! ../utils/utag.js */ "./src/utils/utag.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var _core_constants_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ../core/constants.js */ "./src/core/constants.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");






function formatCooldown(milliseconds) {
  const value = Number(milliseconds);
  if (!Number.isFinite(value)) return '0s';
  const seconds = (value / 1000).toFixed(3).replace(/\.?0+$/, '');
  return seconds + 's';
}
function CooldownTools() {
  const userlvl = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.useSelector)(state => state.user.userlvl);
  const canvases = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.useSelector)(state => state.canvas.canvases);
  const [loading, setLoading] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);
  const [submitting, setSubmitting] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [resp, setResp] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [canvasId, setCanvasId] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');

  // Permanent state from server
  const [permState, setPermState] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({
    isCustom: false,
    userCooldown: 1000,
    vipCooldown: 500,
    cds: 60000,
    baseCooldown: 500,
    vipBaseCooldown: 250,
    vipPlusCooldown: 450,
    vipPlusPlusCooldown: 400,
    updatedAt: null
  });

  // Form inputs
  const [userCd, setUserCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(1000);
  const [vipCd, setVipCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(500);
  const [baseCd, setBaseCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(500);
  const [vipBaseCd, setVipBaseCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(250);
  const [cooldownReserve, setCooldownReserve] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(60);

  // Advanced options
  const [showAdvanced, setShowAdvanced] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [vipPlusCd, setVipPlusCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(450);
  const [vipPlusPlusCd, setVipPlusPlusCd] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(400);
  const loadData = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async () => {
    try {
      const data = new FormData();
      data.append('getcooldowninfo', 'true');
      data.append('canvasid', canvasId);
      const res = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_2__.api)`/api/modtools`, {
        credentials: 'include',
        method: 'POST',
        body: data
      });
      if (res.ok) {
        const json = await res.json();
        if (json.permanent) {
          const selectedState = json.permanent;
          const nextUserCd = selectedState.userCooldown ?? 1000;
          const nextVipCd = selectedState.vipCooldown ?? 500;
          setPermState(selectedState);
          setUserCd(nextUserCd);
          setVipCd(nextVipCd);
          setBaseCd(selectedState.baseCooldown ?? Math.round(nextUserCd * 0.5));
          setVipBaseCd(selectedState.vipBaseCooldown ?? Math.round(nextVipCd * 0.5));
          setCooldownReserve((selectedState.cds ?? 60000) / 1000);
          setVipPlusCd(selectedState.vipPlusCooldown ?? Math.round(nextVipCd * 0.9));
          setVipPlusPlusCd(selectedState.vipPlusPlusCooldown ?? Math.round(nextVipCd * 0.8));
        }
      }
    } catch (err) {
      console.error('Failed to load cooldown info:', err);
    } finally {
      setLoading(false);
    }
  }, [canvasId]);
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    loadData();
  }, [loadData]);
  const applyPreset = (u, v) => {
    setUserCd(u);
    setVipCd(v);
    setVipPlusCd(Math.round(v * 0.9));
    setVipPlusPlusCd(Math.round(v * 0.8));
  };
  const handleSave = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const data = new FormData();
      data.append('setpermanentcooldown', 'true');
      data.append('canvasid', canvasId);
      data.append('usercd', String(userCd));
      data.append('vipcd', String(vipCd));
      data.append('cds', String(Math.round(cooldownReserve * 1000)));
      data.append('basecd', String(baseCd));
      data.append('vipbasecd', String(vipBaseCd));
      data.append('vippluscd', String(vipPlusCd));
      data.append('vippluspluscd', String(vipPlusPlusCd));
      const res = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_2__.api)`/api/modtools`, {
        credentials: 'include',
        method: 'POST',
        body: data
      });
      const text = await res.text();
      setResp(text);
      await loadData();
    } catch (err) {
      setResp(`Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };
  const handleReset = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const data = new FormData();
      data.append('resetpermanentcooldown', 'true');
      data.append('canvasid', canvasId);
      const res = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_2__.api)`/api/modtools`, {
        credentials: 'include',
        method: 'POST',
        body: data
      });
      const text = await res.text();
      setResp(text);
      await loadData();
    } catch (err) {
      setResp(`Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };
  if (userlvl < _core_constants_js__WEBPACK_IMPORTED_MODULE_4__.USERLVL.ADMIN) {
    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("div", {
      className: "content",
      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("h1", {
        children: "\u0130zin Yok"
      })
    });
  }
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
    className: "content margin-container",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("h3", {
      children: [" ", "Permanent Cooldown Settings"]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
      children: "Set permanent pixel cooldowns for all canvases or for one selected canvas."
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
      style: {
        display: 'block',
        margin: '10px 0'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
        children: ["Tuval Se\xE7imi", ":"]
      }), "\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("select", {
        value: canvasId,
        onChange: e => setCanvasId(e.currentTarget.value),
        disabled: submitting,
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("option", {
          value: "",
          children: "All canvases"
        }), Object.entries(canvases || {}).map(([id, canvas]) => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("option", {
          value: id,
          children: canvas.name || id
        }, id))]
      })]
    }), !Object.keys(canvases || {}).length && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
      children: "Canvas list is not available yet. Please refresh the page."
    }), resp && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
      className: "respbox",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
        children: resp
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
        role: "button",
        tabIndex: -1,
        className: "modallink",
        onClick: () => setResp(null),
        children: "Kapat"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
      style: {
        padding: '10px 14px',
        margin: '12px 0',
        backgroundColor: permState.isCustom ? 'rgba(33, 150, 243, 0.15)' : 'rgba(128, 128, 128, 0.15)',
        border: `1px solid ${permState.isCustom ? '#2196F3' : '#888'}`,
        borderRadius: '4px'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("h4", {
        style: {
          margin: '0 0 8px 0'
        },
        children: ["Current Setting", ":\xA0", permState.isCustom ? (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
          style: {
            color: '#2196F3',
            fontWeight: 'bold'
          },
          children: "Custom (Permanent)"
        }) : (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
          style: {
            color: '#aaa',
            fontWeight: 'bold'
          },
          children: "Default (1s User / 0.5s VIP)"
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
        style: {
          margin: '4px 0'
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
          children: ["Regular Users Occupied Pixel Cooldown", ":"]
        }), "\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
          children: formatCooldown(permState.userCooldown)
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
        style: {
          margin: '4px 0'
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
          children: ["VIP Cooldown Pixel", ":"]
        }), "\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
          children: formatCooldown(permState.vipCooldown)
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
        style: {
          margin: '4px 0',
          fontSize: '0.9em',
          color: '#aaa'
        },
        children: ["Blank Pixel Cooldown", ": ", formatCooldown(permState.baseCooldown), " (VIP: ", formatCooldown(permState.vipBaseCooldown), ")"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
        style: {
          margin: '4px 0'
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
          children: ["Cooldown Reserve", ":"]
        }), "\xA0", formatCooldown(permState.cds)]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("div", {
      className: "modaldivider"
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("h4", {
      children: [" ", "Change Cooldown Permanently"]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
      style: {
        margin: '8px 0'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
        children: ["Presets", ":"]
      }), "\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("button", {
        type: "button",
        onClick: () => applyPreset(1000, 500),
        style: {
          marginRight: '6px',
          fontSize: '0.9em'
        },
        children: ["Default", " (1s User / 0.5s VIP)"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("button", {
        type: "button",
        onClick: () => applyPreset(500, 250),
        style: {
          marginRight: '6px',
          fontSize: '0.9em'
        },
        children: ["Fast", " (0.5s / 0.25s VIP)"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("button", {
        type: "button",
        onClick: () => applyPreset(2000, 1000),
        style: {
          marginRight: '6px',
          fontSize: '0.9em'
        },
        children: ["Slow", " (2s / 1s VIP)"]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
      style: {
        margin: '10px 0'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
        style: {
          display: 'block',
          margin: '8px 0'
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
          children: ["Regular Users Occupied Pixel Cooldown (ms)", ":"]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
          type: "number",
          min: "0",
          max: "600000",
          step: "50",
          value: userCd,
          onInput: e => setUserCd(Number(e.currentTarget.value)),
          style: {
            width: '160px',
            marginTop: '4px'
          }
        }), "\xA0ms", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
          style: {
            fontSize: '0.85em',
            color: '#aaa',
            marginLeft: '8px'
          },
          children: ["(", formatCooldown(userCd), ")"]
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
        style: {
          display: 'block',
          margin: '8px 0'
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
          children: ["VIP Cooldown Pixel (ms)", ":"]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
          type: "number",
          min: "0",
          max: "600000",
          step: "50",
          value: vipCd,
          onInput: e => setVipCd(Number(e.currentTarget.value)),
          style: {
            width: '160px',
            marginTop: '4px'
          }
        }), "\xA0ms", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
          style: {
            fontSize: '0.85em',
            color: '#aaa',
            marginLeft: '8px'
          },
          children: ["(", formatCooldown(vipCd), ")"]
        })]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
      style: {
        display: 'block',
        margin: '8px 0'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("strong", {
        children: ["Cooldown Reserve (seconds)", ":"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
        type: "number",
        min: "0",
        max: "600",
        step: "0.1",
        value: cooldownReserve,
        onInput: e => setCooldownReserve(Number(e.currentTarget.value)),
        style: {
          width: '160px',
          marginTop: '4px'
        }
      }), "\xA0s", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
        style: {
          fontSize: '0.85em',
          color: '#aaa',
          marginLeft: '8px'
        },
        children: ["(", formatCooldown(cooldownReserve * 1000), ")"]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
      style: {
        margin: '4px 0',
        fontSize: '0.85em',
        color: '#888'
      },
      children: ["Prince (VIP) uses this cooldown as its base.", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), "King and Emperor have separate cooldown settings.", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), "Void applies each tier's multiplier."]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
      style: {
        margin: '10px 0',
        padding: '10px',
        backgroundColor: 'rgba(0,0,0,0.1)',
        borderRadius: '4px'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("strong", {
        children: "Blank Pixel Cooldowns"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
        style: {
          margin: '4px 0 8px',
          color: '#aaa'
        },
        children: "Set blank pixel cooldowns independently from occupied pixel cooldowns."
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
        style: {
          display: 'block',
          margin: '6px 0'
        },
        children: ["Regular users (ms)", ":", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
          type: "number",
          min: "0",
          max: "600000",
          step: "50",
          value: baseCd,
          onInput: e => setBaseCd(Number(e.currentTarget.value)),
          style: {
            width: '160px',
            marginTop: '4px'
          }
        }), "\xA0ms ", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
          style: {
            color: '#aaa'
          },
          children: ["(", formatCooldown(baseCd), ")"]
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
        style: {
          display: 'block',
          margin: '6px 0'
        },
        children: ["Prince (VIP) (ms)", ":", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
          type: "number",
          min: "0",
          max: "600000",
          step: "50",
          value: vipBaseCd,
          onInput: e => setVipBaseCd(Number(e.currentTarget.value)),
          style: {
            width: '160px',
            marginTop: '4px'
          }
        }), "\xA0ms ", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
          style: {
            color: '#aaa'
          },
          children: ["(", formatCooldown(vipBaseCd), ")"]
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
        style: {
          margin: '4px 0',
          color: '#aaa'
        },
        children: "VIP stack limits: Prince 10 min, King 14 min, Emperor 20 min."
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
      style: {
        margin: '14px 0'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("span", {
        role: "button",
        tabIndex: -1,
        className: "modallink",
        onClick: () => setShowAdvanced(!showAdvanced),
        children: showAdvanced ? `▼ ${"Hide Advanced Settings"}` : ` ${"Show Advanced Settings (King, Emperor)"}`
      }), showAdvanced && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
        style: {
          marginTop: '8px',
          padding: '10px',
          backgroundColor: 'rgba(0,0,0,0.1)',
          borderRadius: '4px'
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
          style: {
            display: 'block',
            margin: '6px 0'
          },
          children: ["King (VIP+) Cooldown (ms), defaults to about 90% of VIP cooldown", ":", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
            type: "number",
            min: "0",
            max: "600000",
            placeholder: String(Math.round(vipCd * 0.9)),
            value: vipPlusCd,
            onInput: e => setVipPlusCd(Number(e.currentTarget.value)),
            style: {
              width: '140px'
            }
          }), "\xA0ms", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
            style: {
              fontSize: '0.85em',
              color: '#aaa',
              marginLeft: '8px'
            },
            children: ["(", formatCooldown(vipPlusCd), ")"]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
          style: {
            display: 'block',
            margin: '6px 0'
          },
          children: ["Emperor (VIP++) Cooldown (ms), defaults to about 80% of VIP cooldown", ":", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
            type: "number",
            min: "0",
            max: "600000",
            placeholder: String(Math.round(vipCd * 0.8)),
            value: vipPlusPlusCd,
            onInput: e => setVipPlusPlusCd(Number(e.currentTarget.value)),
            style: {
              width: '140px'
            }
          }), "\xA0ms", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("span", {
            style: {
              fontSize: '0.85em',
              color: '#aaa',
              marginLeft: '8px'
            },
            children: ["(", formatCooldown(vipPlusPlusCd), ")"]
          })]
        })]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
      style: {
        marginTop: '16px'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("button", {
        type: "button",
        disabled: submitting || loading || userCd < 0 || vipCd < 0 || baseCd < 0 || baseCd > 600000 || vipBaseCd < 0 || vipBaseCd > 600000 || cooldownReserve < 0 || cooldownReserve > 600,
        onClick: handleSave,
        style: {
          padding: '8px 18px',
          fontSize: '1em',
          fontWeight: 'bold',
          marginRight: '8px'
        },
        children: submitting ? '...' : ` ${"Apply Permanently"}`
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("button", {
        type: "button",
        disabled: submitting || loading,
        onClick: handleReset,
        style: {
          padding: '8px 14px',
          fontSize: '1em'
        },
        children: submitting ? '...' : ` ${"Reset to Defaults"}`
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
      style: {
        fontSize: '0.85em',
        color: '#888'
      },
      children: "These settings are stored permanently and take effect immediately for the selected canvas."
    })]
  });
}
/* harmony default export */ __webpack_exports__["default"] = ((0,preact_compat__WEBPACK_IMPORTED_MODULE_1__.memo)(CooldownTools));

/***/ }),

/***/ "./src/components/HistorySelect.jsx":
/*!******************************************!*\
  !*** ./src/components/HistorySelect.jsx ***!
  \******************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var preact_compat__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! preact/compat */ "./node_modules/preact/compat/dist/compat.module.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! ../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var _core_utils_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../core/utils.js */ "./src/core/utils.js");
/* harmony import */ var _store_actions_index_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ../store/actions/index.js */ "./src/store/actions/index.js");
/* harmony import */ var _store_actions_fetch_js__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! ../store/actions/fetch.js */ "./src/store/actions/fetch.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/*
 * LogIn Form
 */







const TIME_CACHE = new Map();
const HistorySelect = ({
  id
}) => {
  const dateSelect = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  const requestControllerRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  const [submitting, setSubmitting] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [times, setTimes] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([]);
  const [max] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)((0,_core_utils_js__WEBPACK_IMPORTED_MODULE_3__.getToday)());
  const [canvasId, canvasStartDate, canvasEndDate, historicalDate, historicalTime] = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_2__.useSelector)(state => [state.canvas.canvasId, state.canvas.canvasStartDate, state.canvas.canvasEndDate, state.canvas.historicalDate, state.canvas.historicalTime], _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_2__.shallowEqual);
  const dispatch = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_2__.useDispatch)();
  const setTime = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)((date, time) => {
    const timeString = time.substring(0, 2) + time.substring(3, 5);
    const dateString = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_3__.dateToString)(date);
    dispatch((0,_store_actions_index_js__WEBPACK_IMPORTED_MODULE_4__.selectHistoricalTime)(dateString, timeString));
  }, [dispatch]);
  const handleDateChange = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async date => {
    if (requestControllerRef.current && !requestControllerRef.current.signal.aborted) {
      requestControllerRef.current.abort();
    }
    const controller = new AbortController();
    requestControllerRef.current = controller;
    const key = `${date}/${canvasId}`;
    const cache = TIME_CACHE.get(key);
    if (cache && cache[1] > Date.now() - 30 * 60 * 1000) {
      requestControllerRef.current = null;
      setSubmitting(false);
      return cache[0];
    }
    setSubmitting(true);
    const newTimes = await (0,_store_actions_fetch_js__WEBPACK_IMPORTED_MODULE_5__.requestHistoricalTimes)(date, canvasId, controller);
    if (controller.signal.aborted || requestControllerRef.current !== controller) {
      // got aborted by future request
      return null;
    }
    requestControllerRef.current = null;
    TIME_CACHE.set(key, [newTimes, Date.now()]);
    setSubmitting(false);
    return newTimes;
  }, [canvasId]);
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => () => {
    requestControllerRef.current?.abort();
  }, []);
  const changeTime = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async diff => {
    if (!times.length || !dateSelect.current?.value) {
      return;
    }
    const newPos = times.indexOf((0,_core_utils_js__WEBPACK_IMPORTED_MODULE_3__.stringToTime)(historicalTime)) + diff;
    let date = dateSelect.current.value;
    if (newPos >= times.length || newPos < 0) {
      if (newPos < 0) {
        dateSelect.current.stepDown(1);
      } else {
        dateSelect.current.stepUp(1);
      }
      date = dateSelect.current.value;
      const newTimes = await handleDateChange(date);
      if (newTimes === null) {
        return;
      }
      let newTime;
      if (newPos < 0 && newTimes.length > 0) {
        newTime = newTimes[newTimes.length - 1];
      } else {
        newTime = newTimes[0] || '00:00';
      }
      setTimes(newTimes);
      setTime(date, newTime);
      return;
    }
    setTime(date, times[newPos]);
  }, [historicalTime, times, handleDateChange, setTime]);

  // account for store getting changed somewhere else
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    let active = true;
    (async () => {
      const date = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_3__.stringToDate)(historicalDate);
      const key = `${date}/${canvasId}`;
      const cache = TIME_CACHE.get(key);
      if (!cache || times !== cache[0]) {
        const newTimes = await handleDateChange(date);
        if (!active || newTimes === null) {
          return;
        }
        setTimes(newTimes);
      }
      if (active && cache && cache[0].length && !cache[0].includes((0,_core_utils_js__WEBPACK_IMPORTED_MODULE_3__.stringToTime)(historicalTime))) {
        setTime(date, cache[0][0]);
      }
    })();
    return () => {
      active = false;
    };
  }, [historicalDate, historicalTime, canvasId, handleDateChange, setTime, times]);
  const selectedDate = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_3__.stringToDate)(historicalDate);
  const selectedTime = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_3__.stringToTime)(historicalTime);
  const displayedTimes = times.length ? times : [selectedTime];
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_6__.jsxs)("div", {
    className: "historyselect",
    id: id,
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_6__.jsx)("input", {
      type: "date",
      pattern: "\\d{4}-\\d{2}-\\d{2}",
      value: selectedDate,
      min: canvasStartDate,
      max: canvasEndDate || max,
      ref: dateSelect,
      autoComplete: "off",
      onChange: async evt => {
        const date = evt.target.value;
        if (!date) {
          return;
        }
        const newTimes = await handleDateChange(date);
        if (newTimes === null) {
          return;
        }
        setTimes(newTimes);
        setTime(date, newTimes[0] || '00:00');
      }
    }, "dateinput"), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_6__.jsxs)("div", {
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_6__.jsxs)("div", {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_6__.jsx)("button", {
          type: "button",
          className: "hsar",
          disabled: !times.length || submitting,
          onClick: () => changeTime(-1),
          children: "\u2190"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_6__.jsx)("select", {
          "aria-label": "Historical time",
          value: selectedTime,
          disabled: !times.length || submitting,
          onChange: evt => setTime(selectedDate, evt.target.value),
          children: displayedTimes.map(value => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_6__.jsx)("option", {
            value: value,
            children: value
          }, value))
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_6__.jsx)("button", {
          type: "button",
          className: "hsar",
          disabled: !times.length || submitting,
          onClick: () => changeTime(+1),
          children: "\u2192"
        })]
      }, "timesel"), submitting && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_6__.jsx)("p", {
        children: `${"Y\xFCkleniyor"}...`
      }), !times.length && !submitting && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_6__.jsx)("p", {
        children: "No times available for this date"
      })]
    }, "timeselcon")]
  });
};
/* harmony default export */ __webpack_exports__["default"] = ((0,preact_compat__WEBPACK_IMPORTED_MODULE_1__.memo)(HistorySelect));

/***/ }),

/***/ "./src/components/IIDTools.jsx":
/*!*************************************!*\
  !*** ./src/components/IIDTools.jsx ***!
  \*************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var preact__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! preact */ "./node_modules/preact/dist/preact.module.js");
/* harmony import */ var preact_compat__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! preact/compat */ "./node_modules/preact/compat/dist/compat.module.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var _core_utils_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ../core/utils.js */ "./src/core/utils.js");
/* harmony import */ var _utils_utag_js__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! ../utils/utag.js */ "./src/utils/utag.js");
/* harmony import */ var _core_constants_js__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(/*! ../core/constants.js */ "./src/core/constants.js");
/* harmony import */ var _hooks_link_js__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(/*! ./hooks/link.js */ "./src/components/hooks/link.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/*
 * Admintools
 */

/* eslint-disable max-len */










async function submitIIDAction(action, iid, bid, iidoruser, identifierList, reason, duration, username, discordId = '') {
  const data = new FormData();
  data.append('iidaction', action);
  switch (action) {
    case 'givecaptcha':
    case 'whitelist':
    case 'unwhitelist':
      {
        if (!iid) {
          return "Bir IID girmelisin";
        }
        data.append('iid', iid);
        break;
      }
    case 'baninfo':
      {
        if (!bid) {
          return "Bir BID girmeniz gerekmektedir";
        }
        data.append('bid', bid);
        break;
      }
    case 'searchalts':
      {
        const time = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_4__.parseInterval)(duration);
        data.append('time', time);
        // fall through
      }
    case 'status':
    case 'checkFlag':
      {
        if (!iidoruser) {
          return "IID veya Kullan\u0131c\u0131 ID'si girmeniz gerekmektedir";
        }
        data.append('iidoruser', iidoruser);
        break;
      }
    case 'checktwink':
      {
        if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(iidoruser)) {
          return "You must enter a valid IID";
        }
        data.append('iidoruser', iidoruser);
        break;
      }
    case 'checkIID':
      {
        if (!/^[1-9]\d*$/.test(iidoruser) || !Number.isSafeInteger(Number(iidoruser))) {
          return "You must enter a valid User ID";
        }
        data.append('iidoruser', iidoruser);
        break;
      }
    case 'checkproxy':
      {
        const isIID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(iidoruser);
        const isUserId = /^[1-9]\d*$/.test(iidoruser) && Number.isSafeInteger(Number(iidoruser));
        if (!isIID && !isUserId) {
          return "Enter a valid IID or numeric User ID";
        }
        data.append('iidoruser', iidoruser);
        break;
      }
    case 'changeusername':
      {
        if (!iidoruser) {
          return "Kullan\u0131c\u0131 ID'si girmeniz gerekmektedir";
        }
        if (!username) {
          return "Kullan\u0131c\u0131 ad\u0131 girmeniz gerekmektedir";
        }
        data.append('iidoruser', iidoruser);
        data.append('username', username);
        break;
      }
    case 'giveNotif':
      {
        if (!iidoruser) {
          return "Enter an IID, User ID, or nickname";
        }
        if (!reason.trim()) {
          return "Enter a notification message";
        }
        if (reason.length > 500) {
          return "Notification messages must be 500 characters or less";
        }
        data.append('iidoruser', iidoruser);
        data.append('reason', reason);
        break;
      }
    case 'linkdiscord':
      {
        if (!iidoruser) {
          return "Enter a User ID, IID, or nickname";
        }
        if (!/^\d{17,20}$/.test(discordId)) {
          return "Enter a valid Discord ID";
        }
        data.append('iidoruser', iidoruser);
        data.append('discordid', discordId);
        break;
      }
    case 'unlinkdiscord':
      {
        if (!iidoruser && !discordId) {
          return "Enter either a User ID, IID, nickname, or Discord ID";
        }
        if (discordId) {
          if (!/^\d{17,20}$/.test(discordId)) {
            return "Enter a valid Discord ID";
          }
          data.append('discordid', discordId);
        } else {
          data.append('iidoruser', iidoruser);
        }
        break;
      }
    case 'banid':
    case 'baniid':
      {
        const time = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_4__.parseInterval)(duration);
        if (!reason) {
          return "Bir sebep girmeniz gerekmektedir";
        }
        data.append('reason', reason);
        data.append('time', time);
        if (!identifierList) {
          return "You must enter at least one identifier";
        }
        data.append('identifiers', identifierList);
        break;
      }
    case 'unban':
      {
        if (!identifierList) {
          return "En az bir IID, Kullan\u0131c\u0131 ID'si veya BID girmeniz gerekmektedir";
        }
        data.append('identifiers', identifierList);
        break;
      }
    default:
    // nothing
  }
  const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_5__.api)`/api/modtools`, {
    credentials: 'include',
    method: 'POST',
    body: data
  });
  if (['checkFlag', 'checktwink', 'checkIID', 'checkproxy', 'searchalts', 'listonline'].includes(action)) {
    const text = await resp.text();
    try {
      return JSON.parse(text);
    } catch {
      return {
        error: text || `Request failed (${resp.status})`
      };
    }
  }
  return resp.text();
}
function countryFlag(country) {
  if (!/^[a-z]{2}$/i.test(country || '') || country.toLowerCase() === 'xx') {
    return '🏳️';
  }
  return String.fromCodePoint(...country.toUpperCase().split('').map(char => 127397 + char.charCodeAt(0)));
}
function getRiskLabel(score) {
  if (score === null || score === undefined || !Number.isFinite(Number(score))) {
    return null;
  }
  if (score >= 85) return 'High';
  if (score >= 60) return 'Elevated';
  if (score >= 30) return 'Moderate';
  return 'Low';
}
const IID_ACTION_LABELS = {
  status: "Status",
  baninfo: "Ban information",
  banid: "Ban by ID (BANID)",
  baniid: "Ban by IID (BANIID)",
  unban: "Unban",
  whitelist: "Add to whitelist",
  unwhitelist: "Remove from whitelist",
  givecaptcha: "Give CAPTCHA",
  changeusername: "Change username",
  listonline: "List online users",
  searchalts: "Search alternate accounts",
  checkFlag: "Check flag",
  checktwink: "Check linked accounts",
  checkIID: "Check IID",
  checkproxy: "Check proxy",
  giveNotif: "Give Notification",
  linkdiscord: "Link Discord ID",
  unlinkdiscord: "Unlink Discord account"
};
function getIIDActionLabel(action) {
  return IID_ACTION_LABELS[action] || action;
}
function ModIIDtools() {
  const [iIDAction, selectIIDAction] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('status');
  const [iid, selectIid] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [bid, selectBid] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [iidOrUser, selectIidOrUser] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [identifierList, setIdentifierList] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [reason, setReason] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [username, setUsername] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [discordId, setDiscordId] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [duration, setDuration] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('3d');
  const [resp, setResp] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [actionResults, setActionResults] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [onlineUsers, setOnlineUsers] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([]);
  const [submitting, setSubmitting] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const link = (0,_hooks_link_js__WEBPACK_IMPORTED_MODULE_7__["default"])();
  const userlvl = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.useSelector)(state => state.user.userlvl);
  if (userlvl < _core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.TRIALMOD) {
    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("div", {
      className: "content",
      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("h1", {
        children: "\u0130zin Yok"
      })
    });
  }
  const iidActionOptions = ['status', 'baninfo', 'banid', 'baniid', 'unban', 'whitelist', 'unwhitelist', 'givecaptcha', 'changeusername', 'listonline', 'searchalts', 'checkFlag', 'checktwink', 'checkIID', 'checkproxy', 'giveNotif', ...(userlvl >= _core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.MOD ? ['linkdiscord', 'unlinkdiscord'] : [])].filter(action => userlvl !== _core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.TRIALMOD || !['baniid', 'givecaptcha', 'changeusername'].includes(action));
  async function toggleIPWhitelist(entry) {
    if (!entry.iid || submitting) {
      return;
    }
    setSubmitting(true);
    try {
      const action = entry.isWhitelisted ? 'unwhitelist' : 'whitelist';
      const result = await submitIIDAction(action, entry.iid, '', '', '', '', '', '');
      let isWhitelisted;
      if (result.includes('whitelisted')) {
        isWhitelisted = true;
      } else if (result.includes('removed user from whitelist') || result.includes('not on whitelist')) {
        isWhitelisted = false;
      } else {
        throw new Error(result || 'Whitelist update failed');
      }
      setActionResults(previous => previous ? {
        ...previous,
        entries: previous.entries.map(item => item.ip === entry.ip ? {
          ...item,
          isWhitelisted
        } : item)
      } : previous);
    } catch (error) {
      setActionResults(previous => previous ? {
        ...previous,
        error: error.message
      } : previous);
    } finally {
      setSubmitting(false);
    }
  }
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("div", {
    className: "content",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("form", {
      onSubmit: async evt => {
        evt.preventDefault();
        if (submitting) {
          return;
        }
        if (iIDAction === 'unlinkdiscord' && !window.confirm("Unlink the Discord account from the selected user?")) {
          return;
        }
        setSubmitting(true);
        try {
          const ret = await submitIIDAction(iIDAction, iid, bid, iidOrUser, identifierList, reason, duration, username, discordId);
          if (['checkFlag', 'checktwink', 'checkIID', 'checkproxy', 'searchalts'].includes(iIDAction)) {
            setActionResults(ret);
            setOnlineUsers([]);
            setResp('');
          } else if (iIDAction === 'listonline') {
            setOnlineUsers(Array.isArray(ret) ? ret : []);
            setActionResults(null);
            setResp(Array.isArray(ret) ? '' : ret.error || ret.errors?.[0] || "Bilinmeyen Hata");
          } else {
            setOnlineUsers([]);
            setActionResults(null);
            setResp(ret);
          }
        } catch (error) {
          const isResultsAction = ['checkFlag', 'checktwink', 'checkIID', 'checkproxy', 'searchalts'].includes(iIDAction);
          if (iIDAction === 'listonline') {
            setOnlineUsers([]);
          }
          setActionResults(isResultsAction ? {
            error: error.message
          } : null);
          setResp(isResultsAction ? '' : error.message);
        } finally {
          setSubmitting(false);
        }
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("h3", {
        children: "IID Eylemleri"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("select", {
        value: iIDAction,
        onChange: e => {
          const sel = e.target;
          selectIIDAction(sel.options[sel.selectedIndex].value);
          setActionResults(null);
          setOnlineUsers([]);
          setResp('');
        },
        children: iidActionOptions.map(opt => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("option", {
          value: opt,
          children: getIIDActionLabel(opt)
        }, opt))
      }), (iIDAction === 'banid' || iIDAction === 'baniid') && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("p", {
          children: "Neden"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("input", {
          maxLength: "200",
          style: {
            width: '100%'
          },
          value: reason,
          placeholder: "Nedeni Gir",
          onChange: evt => setReason(evt.target.value)
        })]
      }, "ban"), iIDAction === 'listonline' && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)(preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.Fragment, {
        children: [resp && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("p", {
          className: "errormessage",
          children: resp
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("div", {
          className: "modtools-flag-table-wrap",
          children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("table", {
            className: "modtools-flag-table",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("thead", {
              children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("tr", {
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                  children: "IID"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                  children: "ID"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                  children: "Nickname"
                })]
              })
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("tbody", {
              children: onlineUsers.map(({
                iid: onlineIid,
                id,
                nickname
              }) => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("tr", {
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                  children: onlineIid
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                  children: id
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                  children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("span", {
                    role: "button",
                    tabIndex: 0,
                    className: "modallink",
                    onClick: () => link('USER', {
                      target: 'parent',
                      args: {
                        username: id
                      }
                    }),
                    children: nickname
                  })
                })]
              }, `${onlineIid}-${id}`))
            })]
          })
        })]
      }), (iIDAction === 'whitelist' || iIDAction === 'unwhitelist' || iIDAction === 'givecaptcha' || iIDAction === 'ipstatus') && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("p", {
        children: ["IID:\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("input", {
          value: iid,
          style: {
            display: 'inline-block',
            width: '100%',
            maxWidth: '37em'
          },
          type: "text",
          placeholder: "xxxx-xxxxx-xxxx",
          onChange: evt => {
            selectIid(evt.target.value.trim());
          }
        })]
      }, "iidactions"), iIDAction === 'baninfo' && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("p", {
        children: ["BID:\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("input", {
          value: bid,
          style: {
            display: 'inline-block',
            width: '100%',
            maxWidth: '37em'
          },
          type: "text",
          placeholder: "xxxx-xxxxx-xxxx",
          onChange: evt => {
            selectBid(evt.target.value.trim());
          }
        })]
      }, "baninfo"), (iIDAction === 'status' || iIDAction === 'searchalts' || iIDAction === 'checkFlag' || iIDAction === 'checktwink' || iIDAction === 'checkIID' || iIDAction === 'checkproxy' || iIDAction === 'linkdiscord' || iIDAction === 'unlinkdiscord') && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("p", {
        children: [iIDAction === 'linkdiscord' || iIDAction === 'unlinkdiscord' ? iIDAction === 'unlinkdiscord' ? "User ID / IID / Nickname (or use Discord ID below):" : "User ID / IID / Nickname:" : iIDAction === 'checkproxy' ? 'IID or User ID:' : iIDAction === 'checktwink' ? 'IID:' : iIDAction === 'checkIID' ? 'User ID:' : 'IID, UserID or Name:', "\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("input", {
          value: iidOrUser,
          style: {
            display: 'inline-block',
            width: '100%',
            maxWidth: '37em'
          },
          type: "text",
          onChange: evt => {
            selectIidOrUser(evt.target.value.trim());
          }
        })]
      }, "status"), (iIDAction === 'linkdiscord' || iIDAction === 'unlinkdiscord') && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("p", {
        children: [iIDAction === 'unlinkdiscord' ? "Discord ID (use instead of the account identifier above):" : "Discord ID:", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("input", {
          value: discordId,
          style: {
            display: 'inline-block',
            width: '100%',
            maxWidth: '37em'
          },
          type: "text",
          inputMode: "numeric",
          placeholder: "123456789012345678",
          onChange: evt => setDiscordId(evt.target.value.trim())
        })]
      }, "discordid"), (iIDAction === 'banid' || iIDAction === 'baniid' || iIDAction === 'searchalts') && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("p", {
          children: [`${"S\xFCre"}: `, (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("input", {
            style: {
              display: 'inline-block',
              width: '100%',
              maxWidth: '7em'
            },
            value: duration,
            placeholder: "0",
            onChange: evt => {
              setDuration(evt.target.value.trim());
            }
          }), "(0 = sonsuz)"]
        })
      }, "duration"), iIDAction === 'changeusername' && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("p", {
          children: ["UserID or Name:", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("input", {
            value: iidOrUser,
            style: {
              display: 'inline-block',
              width: '100%',
              maxWidth: '37em'
            },
            type: "text",
            onChange: evt => {
              selectIidOrUser(evt.target.value.trim());
            }
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("p", {
          children: "Kullan\u0131c\u0131 Ad\u0131"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("input", {
          maxLength: "200",
          style: {
            width: '100%'
          },
          value: username,
          placeholder: "Nedeni Gir",
          onChange: evt => setUsername(evt.target.value)
        })]
      }, "changeusername"), iIDAction === 'giveNotif' && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("p", {
          children: ["IID, ID, or nickname:", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("input", {
            maxLength: "100",
            value: iidOrUser,
            style: {
              display: 'inline-block',
              width: '100%',
              maxWidth: '37em'
            },
            type: "text",
            onChange: evt => selectIidOrUser(evt.target.value.trim())
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("p", {
          children: "Notification message"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("textarea", {
          maxLength: "500",
          style: {
            width: '100%',
            maxWidth: '37em'
          },
          rows: "4",
          value: reason,
          onChange: evt => setReason(evt.target.value)
        })]
      }, "giveNotif"), (iIDAction === 'banid' || iIDAction === 'baniid' || iIDAction === 'unban') && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("p", {
        children: [iIDAction === 'banid' ? "Account ID (UID):" : iIDAction === 'baniid' ? "IID:" : "IID, UID or BID:", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("textarea", {
          style: {
            width: '100%',
            maxWidth: '37em'
          },
          rows: "10",
          cols: "17",
          value: identifierList,
          placeholder: iIDAction === 'banid' ? '12345' : iIDAction === 'baniid' ? 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx' : '',
          onChange: e => setIdentifierList(e.target.value)
        })]
      }, "banunban"), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("p", {
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("button", {
          type: "submit",
          children: submitting ? '...' : "G\xF6nder"
        })
      })]
    }), !['checkFlag', 'checktwink', 'checkIID', 'checkproxy', 'searchalts', 'listonline'].includes(iIDAction) && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("textarea", {
      style: {
        width: '100%'
      },
      rows: resp ? resp.split('\n').length : 10,
      value: resp,
      readOnly: true
    }), actionResults && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("section", {
      className: "modtools-flag-results",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("h3", {
        children: actionResults.target?.name || actionResults.target?.iid || (actionResults.target?.id ? `Account #${actionResults.target.id}` : 'Account')
      }), actionResults.error && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("p", {
        children: actionResults.error
      }), actionResults.type === 'checkproxy' && !actionResults.providerEnabled && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("p", {
        children: "No proxy reputation provider is enabled. Configure IPQS or ProxyCheck to see detection results."
      }), !actionResults.error && !actionResults.entries?.length && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("p", {
        children: actionResults.type === 'searchalts' ? "No alternate accounts or IIDs found." : actionResults.type === 'checktwink' ? "No recorded IP history found for this IID." : actionResults.type === 'checkIID' ? "No recorded IP history found for this account." : actionResults.type === 'checkproxy' ? "No recorded IP history found for this target." : "No recorded IP history found."
      }), !!actionResults.entries?.length && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("div", {
        className: "modtools-flag-table-wrap",
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("table", {
          className: "modtools-flag-table",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("thead", {
            children: actionResults.type === 'searchalts' ? (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("tr", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Type"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Identifier"
              })]
            }) : actionResults.type === 'checkproxy' ? (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("tr", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Country"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "IP"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Proxy detection"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Risk / fraud score"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Connection"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Provider / ASN"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Signals"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Whitelist"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Provider record"
              })]
            }) : actionResults.type === 'checktwink' || actionResults.type === 'checkIID' ? (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("tr", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "\xDClke"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "IP"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: actionResults.type === 'checkIID' ? "IID" : "Alt accounts"
              })]
            }) : (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("tr", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "\xDClke"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "IP"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Last seen"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Proxy check"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("th", {
                children: "Network"
              })]
            })
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("tbody", {
            children: actionResults.entries.map(entry => {
              const key = `${entry.ip}-${entry.iid}`;
              if (actionResults.type === 'searchalts') {
                return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("tr", {
                  children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                    children: entry.kind === 'account' ? "Account" : "IID"
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                    children: entry.identifier
                  })]
                }, `${entry.kind}-${entry.identifier}`);
              }
              if (actionResults.type === 'checkproxy') {
                const info = entry.ipqs || {};
                const signals = [['isProxy', 'Proxy'], ['isVPN', 'VPN'], ['isTOR', 'TOR'], ['isCrawler', 'Crawler'], ['isBot', 'Bot'], ['recentAbuse', 'Recent abuse'], ['isBlacklisted', 'Blacklisted'], ['isPrivate', 'Private IP'], ['isMobile', 'Mobile'], ['hasOpenPorts', 'Open ports'], ['isHostingProvider', 'Hosting'], ['isDataCenter', 'Data center'], ['activeVPN', 'Active VPN'], ['activeTOR', 'Active TOR'], ['publicAccessPoint', 'Public access point'], ['frequentAbuser', 'Frequent abuser'], ['trustedApplication', 'Trusted application'], ['securityScanner', 'Security scanner'], ['sharedIP', 'Shared IP'], ['dynamicIP', 'Dynamic IP']].filter(([field]) => info[field]).map(([, label]) => label);
                const rawRiskScore = info.fraudScore ?? entry.risk;
                const riskLabel = getRiskLabel(rawRiskScore);
                const riskScore = riskLabel ? Math.max(0, Math.min(100, Number(rawRiskScore))) : null;
                return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("tr", {
                  children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("td", {
                    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("span", {
                      "aria-label": entry.country,
                      children: countryFlag(entry.country)
                    }), "\xA0", (entry.country || 'xx').toUpperCase()]
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                    children: entry.ip
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                    children: info.found || entry.hasResult ? entry.proxy ? "Flagged" : "No signal" : entry.source ? "No database record" : "No provider result"
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("td", {
                    children: [riskScore === null ? '—' : `${riskScore}/100 · ${riskLabel}`, info.strictFraudScore !== null && info.strictFraudScore !== undefined ? ` / ${info.strictFraudScore}` : '', riskScore !== null && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("div", {
                      role: "img",
                      "aria-label": `Fraud risk score ${riskScore} out of 100`,
                      style: {
                        background: '#555',
                        height: '0.45em',
                        marginTop: '0.3em',
                        maxWidth: '12em'
                      },
                      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("div", {
                        style: {
                          background: riskScore >= 85 ? '#d44' : riskScore >= 60 ? '#e90' : riskScore >= 30 ? '#db4' : '#4a6',
                          height: '100%',
                          width: `${riskScore}%`
                        }
                      })
                    }), entry.confidence !== null && entry.confidence !== undefined && `Confidence: ${entry.confidence}%`]
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("td", {
                    children: [entry.type || info.connectionType || '—', info.abuseVelocity ? ` · abuse ${info.abuseVelocity}` : '']
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("td", {
                    children: [entry.organization || entry.provider || info.organization || entry.proxyOperator || '—', entry.asn || info.asn ? ` · AS${entry.asn || info.asn}` : '', info.city || entry.city ? ` · ${info.city || entry.city}` : '', info.region || entry.region ? `, ${info.region || entry.region}` : '']
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                    children: signals.length ? signals.join(', ') : '—'
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("td", {
                    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("strong", {
                      children: entry.isWhitelisted ? "Whitelisted" : "Not whitelisted"
                    }), entry.iid && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("button", {
                      type: "button",
                      disabled: submitting,
                      onClick: () => toggleIPWhitelist(entry),
                      children: entry.isWhitelisted ? "Kald\u0131r" : "Whitelist"
                    })]
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("td", {
                    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("details", {
                      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("summary", {
                        children: info.city || info.region || info.isp || 'Details'
                      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("pre", {
                        style: {
                          whiteSpace: 'pre-wrap'
                        },
                        children: JSON.stringify(info, null, 2)
                      })]
                    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("small", {
                      children: [entry.source || "No provider result", (entry.expiresTs || info.expiresTs) && ` · cached until ${new Date(entry.expiresTs || info.expiresTs).toLocaleString()}`]
                    })]
                  })]
                }, key);
              }
              if (actionResults.type === 'checktwink' || actionResults.type === 'checkIID') {
                return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("tr", {
                  children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("td", {
                    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("span", {
                      "aria-label": entry.country,
                      children: countryFlag(entry.country)
                    }), "\xA0", (entry.country || 'xx').toUpperCase()]
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                    children: entry.ip
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                    children: actionResults.type === 'checkIID' ? entry.iid || '—' : entry.accountIds?.length ? entry.accountIds.map((accountId, index) => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
                      children: [index > 0 && ', ', (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("span", {
                        role: "button",
                        tabIndex: 0,
                        className: "modallink",
                        onClick: () => link('USER', {
                          target: 'parent',
                          args: {
                            username: accountId
                          }
                        }),
                        onKeyDown: evt => {
                          if (evt.key === 'Enter' || evt.key === ' ') {
                            evt.preventDefault();
                            link('USER', {
                              target: 'parent',
                              args: {
                                username: accountId
                              }
                            });
                          }
                        },
                        children: accountId
                      })]
                    }, accountId)) : '—'
                  })]
                }, key);
              }
              return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("tr", {
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("td", {
                  children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("span", {
                    "aria-label": entry.country,
                    children: countryFlag(entry.country)
                  }), "\xA0", (entry.country || 'xx').toUpperCase()]
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                  children: entry.ip
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("td", {
                  children: entry.lastSeen ? new Date(entry.lastSeen).toLocaleString() : '—'
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("td", {
                  children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("strong", {
                    children: entry.proxy ? "Flagged" : "No signal"
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("small", {
                    children: entry.proxySource
                  }), entry.proxyType && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("small", {
                    children: ` · ${entry.proxyType}`
                  }), entry.proxyRisk !== null && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsx)("small", {
                    children: ` · risk ${entry.proxyRisk}`
                  })]
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_8__.jsxs)("td", {
                  children: [entry.organization || '—', entry.asn ? ` · AS${entry.asn}` : '']
                })]
              }, key);
            })
          })]
        })
      })]
    })]
  });
}
/* harmony default export */ __webpack_exports__["default"] = ((0,preact_compat__WEBPACK_IMPORTED_MODULE_2__.memo)(ModIIDtools));

/***/ }),

/***/ "./src/components/ManageVip.jsx":
/*!**************************************!*\
  !*** ./src/components/ManageVip.jsx ***!
  \**************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var preact_compat__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! preact/compat */ "./node_modules/preact/compat/dist/compat.module.js");
/* harmony import */ var _core_vip_js__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! ../core/vip.js */ "./src/core/vip.js");
/* harmony import */ var _utils_utag_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../utils/utag.js */ "./src/utils/utag.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");






function ManageVip() {
  const [target, setTarget] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [tier, setTier] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(_core_vip_js__WEBPACK_IMPORTED_MODULE_2__.VIP_TIER.VIP);
  const [duration, setDuration] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('30d');
  const [reason, setReason] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [response, setResponse] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [submitting, setSubmitting] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const vipEnabled = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_4__.useSelector)(state => state.user.vipEnabled);
  const submit = async action => {
    if (submitting || !target.trim() || !reason.trim()) {
      return;
    }
    setSubmitting(true);
    try {
      const data = new FormData();
      data.append('managevip', 'true');
      data.append('vipaction', action);
      data.append('viptarget', target.trim());
      data.append('viptier', String(tier));
      data.append('vipduration', duration.trim());
      data.append('vipreason', reason.trim());
      const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_3__.api)`/api/modtools`, {
        credentials: 'include',
        method: 'POST',
        body: data
      });
      setResponse(await resp.text());
    } catch (error) {
      setResponse(error.message);
    } finally {
      setSubmitting(false);
    }
  };
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("div", {
    className: "content margin-container",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("h3", {
      children: "Manage VIP"
    }), !vipEnabled && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
      children: "VIP perks are currently disabled by server configuration."
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
      children: "Target a user by UID, IID, username, or nickname."
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
      children: ["Kullan\u0131c\u0131", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
        value: target,
        maxLength: 100,
        onInput: event => setTarget(event.currentTarget.value)
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
      children: ["Tier", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("select", {
        value: tier,
        onChange: event => setTier(Number(event.currentTarget.value)),
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("option", {
          value: _core_vip_js__WEBPACK_IMPORTED_MODULE_2__.VIP_TIER.PRINCE,
          children: "Prince (VIP)"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("option", {
          value: _core_vip_js__WEBPACK_IMPORTED_MODULE_2__.VIP_TIER.KING,
          children: "King (VIP+)"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("option", {
          value: _core_vip_js__WEBPACK_IMPORTED_MODULE_2__.VIP_TIER.EMPEROR,
          children: "Emperor (VIP++)"
        })]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
      children: ["S\xFCre", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
        value: duration,
        maxLength: 20,
        placeholder: "30d / 12h / permanent",
        onInput: event => setDuration(event.currentTarget.value)
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
      children: "Use d, h, or m units (up to 10 years), or permanent."
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("label", {
      children: ["Neden", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("input", {
        value: reason,
        maxLength: 200,
        onInput: event => setReason(event.currentTarget.value)
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsxs)("p", {
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("button", {
        type: "button",
        disabled: submitting || !target.trim() || !reason.trim() || !vipEnabled,
        onClick: () => submit('grant'),
        children: submitting ? '...' : "Grant VIP"
      }), ' ', (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("button", {
        type: "button",
        disabled: submitting || !target.trim() || !reason.trim() || !vipEnabled,
        onClick: () => submit('revoke'),
        children: submitting ? '...' : "Revoke VIP"
      })]
    }), response && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_5__.jsx)("p", {
      role: "status",
      children: response
    })]
  });
}
/* harmony default export */ __webpack_exports__["default"] = ((0,preact_compat__WEBPACK_IMPORTED_MODULE_1__.memo)(ManageVip));

/***/ }),

/***/ "./src/components/ModLogTools.jsx":
/*!****************************************!*\
  !*** ./src/components/ModLogTools.jsx ***!
  \****************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! ../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var _utils_utag_js__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! ../utils/utag.js */ "./src/utils/utag.js");
/* harmony import */ var _icons_IoIosRefresh_svg__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../icons/IoIosRefresh.svg */ "./src/icons/IoIosRefresh.svg");
/* harmony import */ var _hooks_interval_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ./hooks/interval.js */ "./src/components/hooks/interval.js");
/* harmony import */ var _core_utils_js__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! ../core/utils.js */ "./src/core/utils.js");
/* harmony import */ var _core_constants_js__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(/*! ../core/constants.js */ "./src/core/constants.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/*
 * watching live logs, selective by moderation level
 */








const ModLogTools = () => {
  const [logLines, setLogLines] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([]);
  const [liveUpdate, setLiveUpdate] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);
  const [filterTerm, setFilterTerm] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const lastTsRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(0);
  const updateLogs = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async () => {
    const lastTs = lastTsRef.current;

    /* null indicated we are already fetching */
    if (lastTs === null) {
      return;
    }
    lastTsRef.current = null;
    const data = new FormData();
    data.append('livelog', true);
    data.append('lastts', lastTs);
    let newLogs;
    try {
      let res = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_2__.api)`/api/modtools`, {
        credentials: 'include',
        method: 'POST',
        body: data
      });
      if (!res.ok) {
        throw new Error();
      }
      res = await res.json();
      if (!res.length) {
        throw new Error();
      }
      lastTsRef.current = res[0][0];
      newLogs = res.map(([ts,, typeDescription, params, uid, name]) => {
        const date = new Date(ts);
        // eslint-disable-next-line max-len
        return `${date.toLocaleDateString()}-${date.toLocaleTimeString()} ${name ? (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_5__.escapeMd)(name) : 'N/A'} ${uid || 0} ${typeDescription.replaceAll(' ', '-')} ${params.join(' ')}`;
      });
    } catch {
      lastTsRef.current = lastTs;
      return;
    }
    if (newLogs.length) {
      setLogLines(lines => {
        let newLines = newLogs.concat(lines);
        if (newLines.length > 500) {
          newLines.splice(500);
        }
        return newLines;
      });
    }
  }, []);
  const doLiveUpdate = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
    if (liveUpdate) updateLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveUpdate]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(updateLogs, []);
  (0,_hooks_interval_js__WEBPACK_IMPORTED_MODULE_4__["default"])(doLiveUpdate, 4500);
  const logText = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useMemo)(() => {
    let filteredLogLines = logLines;
    if (filterTerm) {
      const insensitiveFilterTerm = filterTerm.toLowerCase();
      filteredLogLines = filteredLogLines.filter(l => l.toLowerCase().includes(insensitiveFilterTerm));
    }
    return filteredLogLines.join('\n');
  }, [logLines, filterTerm]);
  const userlvl = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_1__.useSelector)(state => state.user.userlvl);
  if (userlvl < _core_constants_js__WEBPACK_IMPORTED_MODULE_6__.USERLVL.CHATMOD) {
    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("div", {
      className: "content",
      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("h1", {
        children: "\u0130zin Yok"
      })
    });
  }
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("div", {
    className: "content",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
      children: ["Filter", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
        type: "text",
        placeholder: "Arama Terimi",
        onChange: evt => {
          evt.stopPropagation();
          let term = evt.target.value.trim();
          if (!term) {
            term = null;
          }
          if (term !== filterTerm) {
            setFilterTerm(term);
          }
        }
      }), "\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        title: "Yenile",
        onClick: evt => {
          evt.stopPropagation();
          updateLogs();
        },
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)(_icons_IoIosRefresh_svg__WEBPACK_IMPORTED_MODULE_3__["default"], {})
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
      children: ["Live update:\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
        type: "checkbox",
        checked: liveUpdate,
        onChange: evt => {
          evt.stopPropagation();
          if (!liveUpdate) {
            updateLogs();
          }
          setLiveUpdate(!liveUpdate);
        }
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("textarea", {
      style: {
        width: '100%'
      },
      rows: 40,
      value: logText,
      readOnly: true
    })]
  });
};
/* harmony default export */ __webpack_exports__["default"] = (ModLogTools);

/***/ }),

/***/ "./src/components/Watchtools.jsx":
/*!***************************************!*\
  !*** ./src/components/Watchtools.jsx ***!
  \***************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var preact__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! preact */ "./node_modules/preact/dist/preact.module.js");
/* harmony import */ var preact_compat__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! preact/compat */ "./node_modules/preact/compat/dist/compat.module.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var _utils_clipboard_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ../utils/clipboard.js */ "./src/utils/clipboard.js");
/* harmony import */ var _core_utils_js__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! ../core/utils.js */ "./src/core/utils.js");
/* harmony import */ var _utils_utag_js__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(/*! ../utils/utag.js */ "./src/utils/utag.js");
/* harmony import */ var _store_actions_index_js__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(/*! ../store/actions/index.js */ "./src/store/actions/index.js");
/* harmony import */ var _core_constants_js__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(/*! ../core/constants.js */ "./src/core/constants.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/*
 * ModWatchtools
 * Tools to check who placed what where
 */











const keepState = {
  tlcoords: '',
  brcoords: '',
  interval: '15m',
  iid: ''
};
async function submitWatchAction(action, canvas, tlcoords, brcoords, interval, iid, callback) {
  let time = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_5__.parseInterval)(interval);
  if (!time) {
    callback({
      info: "Aral\u0131k ge\xE7ersiz"
    });
    return;
  }
  time = Date.now() - time;
  const data = new FormData();
  data.append('watchaction', action);
  data.append('canvasid', canvas);
  data.append('ulcoor', tlcoords);
  data.append('brcoor', brcoords);
  data.append('time', time);
  data.append('iid', iid);
  try {
    const resp = await fetch((0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_6__.api)`/api/modtools`, {
      credentials: 'include',
      method: 'POST',
      body: data
    });
    const responseText = await resp.text();
    let response;
    try {
      response = JSON.parse(responseText);
    } catch {
      response = {
        info: responseText
      };
    }
    if (!response || typeof response !== 'object' || Array.isArray(response)) {
      response = {
        info: responseText || String(response)
      };
    }
    if (!resp.ok && !response.info) {
      response.info = `Request failed with HTTP ${resp.status}`;
    }
    callback(response);
  } catch (err) {
    callback({
      info: `Error: ${err.message}`
    });
  }
}
function ModWatchtools() {
  const [sortAsc, setSortAsc] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);
  const [sortBy, setSortBy] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(0);
  const [table, setTable] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({});
  const [resp, setResp] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [submitting, setSubmitting] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [checkedValues, setCheckedValues] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(new Set());
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    setCheckedValues(new Set());
  }, [table]);
  const checkValue = evt => {
    const {
      target
    } = evt;
    const newCheckedValues = new Set(checkedValues);
    if (target.checked) {
      newCheckedValues.add(target.value);
    } else {
      newCheckedValues.delete(target.value);
    }
    setCheckedValues(newCheckedValues);
  };
  const [canvasId, canvases, userlvl] = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.useSelector)(state => [state.canvas.canvasId, state.canvas.canvases, state.user.userlvl], _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.shallowEqual);
  const dispatch = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.useDispatch)();
  const handleWatchResponse = ret => {
    setSubmitting(false);
    if (ret && Array.isArray(ret.columns) && Array.isArray(ret.types) && Array.isArray(ret.rows) && ret.columns.length === ret.types.length && ret.rows.every(row => Array.isArray(row) && row.length === ret.columns.length)) {
      setResp(typeof ret.info === 'string' ? ret.info : null);
      setSortBy(0);
      setTable({
        columns: ret.columns,
        types: ret.types,
        rows: ret.rows,
        ts: Date.now()
      });
      return;
    }
    const responseInfo = typeof ret?.info === 'string' && ret.info;
    const responseError = typeof ret?.error === 'string' ? ret.error : "Watcher returned an invalid response";
    setResp(responseInfo || responseError);
  };
  if (userlvl < _core_constants_js__WEBPACK_IMPORTED_MODULE_8__.USERLVL.TRIALMOD) {
    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("div", {
      className: "content",
      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("h1", {
        children: "\u0130zin Yok"
      })
    });
  }
  const {
    columns,
    types,
    rows,
    ts
  } = table;
  const cidColumn = types ? types.indexOf('cid') : -1;
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsxs)("div", {
    style: {
      textAlign: 'center'
    },
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsxs)("div", {
      className: "content",
      children: [resp && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsxs)("div", {
        className: "respbox",
        children: [resp.split('\n').map(line => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("p", {
          children: line
        }, line.slice(0, 3))), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("span", {
          role: "button",
          tabIndex: -1,
          className: "modallink",
          onClick: () => setResp(null),
          children: "Kapat"
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("p", {
        children: "Bir alanda kimlerin piksel att\u0131\u011F\u0131n\u0131 g\xF6r"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsxs)("p", {
        children: ["Tuval", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("select", {
          value: canvasId,
          onChange: e => {
            const sel = e.target;
            dispatch((0,_store_actions_index_js__WEBPACK_IMPORTED_MODULE_7__.selectCanvas)(sel.options[sel.selectedIndex].value));
          },
          children: Object.keys(canvases).filter(c => !canvases[c].v).map(canvas => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("option", {
            value: canvas,
            children: canvases[canvas].title
          }, canvas))
        }), ` ${"Aral\u0131k"}: `, (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("input", {
          defaultValue: keepState.interval,
          style: {
            display: 'inline-block',
            width: '100%',
            maxWidth: '5em'
          },
          type: "text",
          placeholder: "15m",
          onChange: evt => {
            const newInterval = evt.target.value.trim();
            keepState.interval = newInterval;
          }
        }), ` ${"IID (tercihen)"}: `, (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("input", {
          defaultValue: keepState.iid,
          style: {
            display: 'inline-block',
            width: '100%',
            maxWidth: '10em'
          },
          type: "text",
          placeholder: "xxxx-xxxxx-xxxx",
          onChange: evt => {
            const newIid = evt.target.value.trim();
            keepState.iid = newIid;
          }
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsxs)("p", {
        children: ["Sol \xFCst k\xF6\u015Fe", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("input", {
          defaultValue: keepState.tlcoords,
          style: {
            display: 'inline-block',
            width: '100%',
            maxWidth: '15em'
          },
          type: "text",
          placeholder: "X_Y or URL",
          onChange: evt => {
            let co = evt.target.value.trim();
            co = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_5__.coordsFromString)(co);
            if (co) {
              co = co.join('_');
              evt.target.value = co;
            }
            keepState.tlcoords = co;
          }
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsxs)("p", {
        children: ["Sa\u011F alt k\xF6\u015Fe", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("input", {
          defaultValue: keepState.brcoords,
          style: {
            display: 'inline-block',
            width: '100%',
            maxWidth: '15em'
          },
          type: "text",
          placeholder: "X_Y or URL",
          onChange: evt => {
            let co = evt.target.value.trim();
            co = (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_5__.coordsFromString)(co);
            if (co) {
              co = co.join('_');
              evt.target.value = co;
            }
            keepState.brcoords = co;
          }
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("button", {
        type: "button",
        onClick: () => {
          if (submitting) {
            return;
          }
          setSubmitting(true);
          submitWatchAction('all', canvasId, keepState.tlcoords, keepState.brcoords, keepState.interval, keepState.iid, handleWatchResponse);
        },
        children: submitting ? '...' : "Pikselleri Al"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("button", {
        type: "button",
        onClick: () => {
          if (submitting) {
            return;
          }
          setSubmitting(true);
          submitWatchAction('summary', canvasId, keepState.tlcoords, keepState.brcoords, keepState.interval, keepState.iid, handleWatchResponse);
        },
        children: submitting ? '...' : "Kullan\u0131c\u0131lar\u0131 Al"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("br", {}), rows && columns && types && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("div", {
        className: "modaldivider"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsxs)("table", {
        className: "watchtable",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("thead", {
          children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("tr", {
            children: columns.slice(1).map((col, ind) => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("th", {
              style: sortBy - 1 === ind ? {
                cursor: 'pointer',
                fontWeight: 'normal'
              } : {
                cursor: 'pointer'
              },
              onClick: () => {
                if (sortBy - 1 === ind) {
                  setSortAsc(!sortAsc);
                } else {
                  setSortBy(ind + 1);
                }
              },
              children: col
            }, col))
          })
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("tbody", {
          children: rows.sort((a, b) => {
            a = a[sortBy];
            b = b[sortBy];
            if (typeof a === 'string' && typeof b === 'string') {
              let ret = a.localeCompare(b);
              if (sortAsc) ret *= -1;
              return ret;
            }
            if (!a || a === 'N/A') a = 0;
            if (!b || b === 'N/A') b = 0;
            if (a < b) return sortAsc ? -1 : 1;
            if (a > b) return sortAsc ? 1 : -1;
            return 0;
          }).map(row => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("tr", {
            children: row.slice(1).map((val, ind) => {
              const type = types[ind + 1];
              if (val === null) {
                return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                  children: "N/A"
                }, type);
              }
              switch (type) {
                case 'ts':
                  {
                    const date = new Date(val);
                    const hours = date.getHours();
                    const minutes = `0${date.getMinutes()}`.slice(-2);
                    const seconds = `0${date.getSeconds()}`.slice(-2);
                    const ms = `00${date.getMilliseconds()}`.slice(-3);
                    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                      title: date.toLocaleDateString(),
                      children: `${hours}:${minutes}:${seconds}.${ms}`
                    }, type);
                  }
                case 'clr':
                  {
                    const cid = cidColumn > 0 ? row[cidColumn] : canvasId;
                    const rgb = canvases[cid] && canvases[cid].colors && canvases[cid].colors[val];
                    if (!rgb) {
                      return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                        children: val
                      }, type);
                    }
                    const color = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
                    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                      style: {
                        backgroundColor: color
                      },
                      children: val
                    }, type);
                  }
                case 'coord':
                  {
                    const cid = cidColumn > 0 ? row[cidColumn] : canvasId;
                    const ident = canvases[cid] && canvases[cid].ident;
                    const coords = `./#${ident},${val},47`;
                    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("a", {
                        href: coords,
                        children: val
                      })
                    }, type);
                  }
                case 'flag':
                  {
                    const flag = val.toLowerCase();
                    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                      title: val,
                      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("img", {
                        style: {
                          height: '1em',
                          imageRendering: 'crisp-edges'
                        },
                        alt: val,
                        src: (0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_6__.cdn)`/cf/${flag}.gif`
                      })
                    }, type);
                  }
                case 'cid':
                  {
                    const ident = canvases[val]?.ident;
                    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                      children: ident
                    }, type);
                  }
                case 'code':
                  {
                    const code = Number(val);
                    let color = '#8eff8e';
                    if (code === 9) {
                      /* stack used up */
                      color = 'yellow';
                    } else if (code === 10) {
                      /* captcha */
                      color = 'orange';
                    } else if (code > 0) {
                      /* other error */
                      color = 'red';
                    }
                    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                      style: {
                        backgroundColor: color
                      },
                      children: val
                    }, type);
                  }
                case 'cidr':
                  {
                    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("span", {
                        role: "button",
                        tabIndex: -1,
                        style: {
                          cursor: 'pointer',
                          whiteSpace: 'initial'
                        },
                        title: "Panoya Kopyala",
                        onClick: () => (0,_utils_clipboard_js__WEBPACK_IMPORTED_MODULE_4__["default"])(val.slice(0, val.indexOf('/'))),
                        children: val
                      })
                    }, type);
                  }
                case 'uuid':
                  {
                    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsxs)("div", {
                        className: "checkcontainer",
                        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("input", {
                          type: "checkbox",
                          value: val,
                          checked: checkedValues.has(val),
                          onChange: checkValue
                        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("span", {
                          role: "button",
                          tabIndex: -1,
                          className: "modallink",
                          style: {
                            whiteSpace: 'initial'
                          },
                          title: "Panoya Kopyala",
                          onClick: () => (0,_utils_clipboard_js__WEBPACK_IMPORTED_MODULE_4__["default"])(val),
                          children: val
                        })]
                      })
                    }, type);
                  }
                case 'user':
                  {
                    const seperator = val.lastIndexOf(',');
                    if (seperator === -1) {
                      return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("span", {
                          children: val
                        })
                      }, type);
                    }
                    const uid = val.slice(seperator + 1);
                    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsxs)("div", {
                        className: "checkcontainer",
                        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("input", {
                          type: "checkbox",
                          value: uid,
                          checked: checkedValues.has(uid),
                          onChange: checkValue
                        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("span", {
                          role: "button",
                          tabIndex: -1,
                          className: "modallink",
                          title: "Kullan\u0131c\u0131 ID'sini Panoya Kopyala",
                          onClick: () => (0,_utils_clipboard_js__WEBPACK_IMPORTED_MODULE_4__["default"])(uid),
                          children: `${val.slice(0, seperator)} [${uid}]`
                        })]
                      })
                    }, type);
                  }
                default:
                  {
                    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("td", {
                      children: val
                    }, type);
                  }
              }
            })
          }, row[0]))
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("br", {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_9__.jsx)("button", {
        type: "button",
        onClick: () => (0,_utils_clipboard_js__WEBPACK_IMPORTED_MODULE_4__["default"])(Array.from(checkedValues).join('\n')),
        disabled: checkedValues.size === 0,
        children: "Se\xE7iliyi Panoya Kopyala"
      })]
    }, ts)]
  });
}

// possible types:
// 'coord', 'clr', 'ts', 'user', 'uuid', 'string', 'number', 'flag', 'cid'

/* harmony default export */ __webpack_exports__["default"] = ((0,preact_compat__WEBPACK_IMPORTED_MODULE_2__.memo)(ModWatchtools));

/***/ }),

/***/ "./src/components/windows/Modtools.jsx":
/*!*********************************************!*\
  !*** ./src/components/windows/Modtools.jsx ***!
  \*********************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var preact__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! preact */ "./node_modules/preact/dist/preact.module.js");
/* harmony import */ var preact_compat__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! preact/compat */ "./node_modules/preact/compat/dist/compat.module.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var _context_window_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ../context/window.js */ "./src/components/context/window.js");
/* harmony import */ var _Canvastools_jsx__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! ../Canvastools.jsx */ "./src/components/Canvastools.jsx");
/* harmony import */ var _Admintools_jsx__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(/*! ../Admintools.jsx */ "./src/components/Admintools.jsx");
/* harmony import */ var _Watchtools_jsx__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(/*! ../Watchtools.jsx */ "./src/components/Watchtools.jsx");
/* harmony import */ var _ModLogTools_jsx__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(/*! ../ModLogTools.jsx */ "./src/components/ModLogTools.jsx");
/* harmony import */ var _IIDTools_jsx__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(/*! ../IIDTools.jsx */ "./src/components/IIDTools.jsx");
/* harmony import */ var _ManageVip_jsx__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(/*! ../ManageVip.jsx */ "./src/components/ManageVip.jsx");
/* harmony import */ var _ChaosTools_jsx__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(/*! ../ChaosTools.jsx */ "./src/components/ChaosTools.jsx");
/* harmony import */ var _CooldownTools_jsx__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(/*! ../CooldownTools.jsx */ "./src/components/CooldownTools.jsx");
/* harmony import */ var _core_constants_js__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(/*! ../../core/constants.js */ "./src/core/constants.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/*
 * Modtools
 */















const CONTENT = {
  Canvas: _Canvastools_jsx__WEBPACK_IMPORTED_MODULE_5__["default"],
  Admin: _Admintools_jsx__WEBPACK_IMPORTED_MODULE_6__["default"],
  Watch: _Watchtools_jsx__WEBPACK_IMPORTED_MODULE_7__["default"],
  IID: _IIDTools_jsx__WEBPACK_IMPORTED_MODULE_9__["default"],
  Logs: _ModLogTools_jsx__WEBPACK_IMPORTED_MODULE_8__["default"],
  'Manage VIP': _ManageVip_jsx__WEBPACK_IMPORTED_MODULE_10__["default"],
  'Chaos Event': _ChaosTools_jsx__WEBPACK_IMPORTED_MODULE_11__["default"],
  Cooldown: _CooldownTools_jsx__WEBPACK_IMPORTED_MODULE_12__["default"]
};
function getPartLabel(part) {
  switch (part) {
    case 'Manage VIP':
      return "Manage VIP";
    case 'Chaos Event':
      return "Chaos Event";
    case 'Cooldown':
      return "Bekleme S\xFCresi";
    default:
      return part;
  }
}
function Modtools() {
  const {
    args,
    setArgs,
    setTitle
  } = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useContext)(_context_window_js__WEBPACK_IMPORTED_MODULE_4__["default"]);
  const {
    activeTab
  } = args;
  const setActiveTab = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(label => {
    setArgs({
      activeTab: label
    });
    setTitle(getPartLabel(label));
  }, [setArgs, setTitle]);
  const userlvl = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_3__.useSelector)(state => state.user.userlvl);
  const parts = Object.keys(CONTENT).filter(part => {
    switch (part) {
      case 'Admin':
        return userlvl >= _core_constants_js__WEBPACK_IMPORTED_MODULE_13__.USERLVL.ADMIN;
      case 'Watch':
      case 'IID':
        return userlvl >= _core_constants_js__WEBPACK_IMPORTED_MODULE_13__.USERLVL.TRIALMOD;
      case 'Canvas':
        return userlvl >= _core_constants_js__WEBPACK_IMPORTED_MODULE_13__.USERLVL.JANNY;
      case 'Logs':
        return userlvl >= _core_constants_js__WEBPACK_IMPORTED_MODULE_13__.USERLVL.CHATMOD;
      case 'Manage VIP':
      case 'Chaos Event':
      case 'Cooldown':
        return userlvl >= _core_constants_js__WEBPACK_IMPORTED_MODULE_13__.USERLVL.ADMIN;
      default:
        return false;
    }
  });
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useLayoutEffect)(() => {
    if (!activeTab || !parts.includes(activeTab)) {
      setActiveTab(parts[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, parts.join(',')]);
  const Content = CONTENT[activeTab];
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_14__.jsxs)(preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_14__.Fragment, {
    children: [parts.length > 1 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_14__.jsxs)("div", {
      className: "content tab-container margin-container",
      children: [parts.map((part, ind) => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_14__.jsxs)(preact__WEBPACK_IMPORTED_MODULE_1__.Fragment, {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_14__.jsx)("span", {
          role: "button",
          tabIndex: -1,
          className: activeTab === part ? 'modallink selected' : 'modallink',
          onClick: () => setActiveTab(part),
          children: getPartLabel(part)
        }), ind !== parts.length - 1 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_14__.jsx)("span", {
          className: "hdivider"
        })]
      }, part)), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_14__.jsx)("div", {
        className: "modaldivider"
      })]
    }, "tabm"), Content && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_14__.jsx)(Content, {})]
  });
}
/* harmony default export */ __webpack_exports__["default"] = ((0,preact_compat__WEBPACK_IMPORTED_MODULE_2__.memo)(Modtools));

/***/ }),

/***/ "./src/components/hooks/interval.js":
/*!******************************************!*\
  !*** ./src/components/hooks/interval.js ***!
  \******************************************/
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");

function useInterval(callback, delay) {
  const savedCallback = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)();

  // Remember the latest callback.
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    savedCallback.current = callback;
  }, [callback]);

  // Set up the interval.

  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    function tick() {
      savedCallback.current();
    }
    if (delay !== null) {
      tick();
      const id = setInterval(tick, delay);
      return () => clearInterval(id);
    }
    return undefined;
  }, [delay]);
}
/* harmony default export */ __webpack_exports__["default"] = (useInterval);

/***/ })

}]);