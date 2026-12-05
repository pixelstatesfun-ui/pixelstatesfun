"use strict";
(self["webpackChunkpixelstates"] = self["webpackChunkpixelstates"] || []).push([["stats"],{

/***/ "./src/components/CooldownChanges.jsx":
/*!********************************************!*\
  !*** ./src/components/CooldownChanges.jsx ***!
  \********************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_compat__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/compat */ "./node_modules/preact/compat/dist/compat.module.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! ../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var _utils_utag_js__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! ../utils/utag.js */ "./src/utils/utag.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/*
 * display cooldown changes per country
 */

/* eslint-disable max-len */





const CooldownChanges = () => {
  const cooldownChanges = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_1__.useSelector)(state => state.ranks.cooldownChanges);
  if (!cooldownChanges.length) {
    return null;
  }
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)(preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.Fragment, {
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("h3", {
      children: "\xDClke Ba\u015F\u0131na Ge\xE7erli Bekleme S\xFCresi De\u011Fi\u015Fiklikleri"
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("table", {
      style: {
        display: 'inline'
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("thead", {
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("tr", {
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("th", {
            children: "\xDClke"
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("th", {
            children: "\xC7arpan"
          })]
        })
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("tbody", {
        children: cooldownChanges.map(([cc, factor]) => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("tr", {
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("td", {
            title: cc,
            className: "tab-cc-cell",
            children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("img", {
              alt: cc,
              src: (0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_2__.cdn)`/cf/${cc}.gif`
            })
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("td", {
            children: ["x\xA0", factor]
          })]
        }, cc))
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("p", {
      children: "Bekleme s\xFCresi genellikle bask\u0131n olan bir \xFClke i\xE7in otomatik olarak de\u011Fi\u015Ftirilir. \xD6rne\u011Fin bir yay\u0131nc\u0131 bask\u0131n\u0131 durumunda."
    })]
  });
};
/* harmony default export */ __webpack_exports__["default"] = ((0,preact_compat__WEBPACK_IMPORTED_MODULE_0__.memo)(CooldownChanges));

/***/ }),

/***/ "./src/components/windows/Statistics.jsx":
/*!***********************************************!*\
  !*** ./src/components/windows/Statistics.jsx ***!
  \***********************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var preact_compat__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! preact/compat */ "./node_modules/preact/compat/dist/compat.module.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! ../../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var chart_js__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(/*! chart.js */ "./node_modules/chart.js/dist/chart.js");
/* harmony import */ var _utils_react_chartjs__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../../utils/react-chartjs */ "./src/utils/react-chartjs.js");
/* harmony import */ var _Table_jsx__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ../Table.jsx */ "./src/components/Table.jsx");
/* harmony import */ var _utils_utag_js__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! ../../utils/utag.js */ "./src/utils/utag.js");
/* harmony import */ var _store_actions_thunks_js__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(/*! ../../store/actions/thunks.js */ "./src/store/actions/thunks.js");
/* harmony import */ var _core_utils_js__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(/*! ../../core/utils.js */ "./src/core/utils.js");
/* harmony import */ var _store_selectors_gui_js__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(/*! ../../store/selectors/gui.js */ "./src/store/selectors/gui.js");
/* harmony import */ var _store_selectors_ranks_js__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(/*! ../../store/selectors/ranks.js */ "./src/store/selectors/ranks.js");
/* harmony import */ var _context_window_js__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(/*! ../context/window.js */ "./src/components/context/window.js");
/* harmony import */ var _core_chartSettings_js__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(/*! ../../core/chartSettings.js */ "./src/core/chartSettings.js");
/* harmony import */ var _CooldownChanges_jsx__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(/*! ../CooldownChanges.jsx */ "./src/components/CooldownChanges.jsx");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/*
 * Rankings Tabs
 */

/* eslint-disable max-len */
















chart_js__WEBPACK_IMPORTED_MODULE_14__.Chart.register(chart_js__WEBPACK_IMPORTED_MODULE_14__.CategoryScale, chart_js__WEBPACK_IMPORTED_MODULE_14__.LinearScale, chart_js__WEBPACK_IMPORTED_MODULE_14__.PointElement, chart_js__WEBPACK_IMPORTED_MODULE_14__.LineElement, chart_js__WEBPACK_IMPORTED_MODULE_14__.Title, chart_js__WEBPACK_IMPORTED_MODULE_14__.Tooltip, chart_js__WEBPACK_IMPORTED_MODULE_14__.Legend, chart_js__WEBPACK_IMPORTED_MODULE_14__.LineController,
// for pie chart
chart_js__WEBPACK_IMPORTED_MODULE_14__.PieController, chart_js__WEBPACK_IMPORTED_MODULE_14__.ArcElement);
const Rankings = () => {
  const lastStatsFetch = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_2__.useSelector)(state => state.ranks.lastFetch);
  const [totalRanking, totalDailyRanking, factionRanking, dailyFactionRanking, dailyCRanking, prevTop, onlineStats, cHistStats, cHourlyStats, histStats, pDailyStats, pHourlyStats] = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_2__.useSelector)(_store_selectors_ranks_js__WEBPACK_IMPORTED_MODULE_9__.selectStats, _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_2__.shallowEqual);
  const isDarkMode = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_2__.useSelector)(_store_selectors_gui_js__WEBPACK_IMPORTED_MODULE_8__.selectIsDarkMode);
  const dispatch = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_2__.useDispatch)();
  const [statsLoading, setStatsLoading] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [statsError, setStatsError] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const statsRequestPendingRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(false);
  const {
    args: {
      activeTab = 'total'
    },
    setArgs,
    setTitle
  } = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useContext)(_context_window_js__WEBPACK_IMPORTED_MODULE_10__["default"]);
  const tabNames = {
    total: "Toplam",
    today: "Bug\xFCn",
    yesterday: "D\xFCn",
    factionsTotal: "\xD6rg\xFCt\xFCn Toplam\u0131",
    factionsToday: "Bug\xFCn\xFCn \xD6rg\xFCtleri",
    countries: "Bug\xFCnk\xFC \xDClkeler",
    charts: "Tablolar"
  };
  const setActiveTab = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(tab => {
    setArgs({
      activeTab: tab
    });
    setTitle(tabNames[tab]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setArgs, setTitle]);
  const loadStats = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async () => {
    if (statsRequestPendingRef.current) {
      return;
    }
    statsRequestPendingRef.current = true;
    setStatsLoading(true);
    setStatsError(null);
    try {
      const result = await dispatch((0,_store_actions_thunks_js__WEBPACK_IMPORTED_MODULE_6__.fetchStats)());
      if (result?.errors) {
        setStatsError(result.errors.join(', '));
      }
    } catch (error) {
      setStatsError(error.message);
    } finally {
      statsRequestPendingRef.current = false;
      setStatsLoading(false);
    }
  }, [dispatch]);
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    loadStats();
    const interval = window.setInterval(loadStats, 300000);
    return () => window.clearInterval(interval);
  }, [loadStats]);
  const [onlineOpts, histOpts, pDailyOpts, cHistOpts] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useMemo)(() => {
    if (activeTab !== 'charts') {
      return [null, null, null, null];
    }
    return [(0,_core_chartSettings_js__WEBPACK_IMPORTED_MODULE_11__.getOnlineStatsOpts)(isDarkMode), (0,_core_chartSettings_js__WEBPACK_IMPORTED_MODULE_11__.getHistChartOpts)(isDarkMode), (0,_core_chartSettings_js__WEBPACK_IMPORTED_MODULE_11__.getPDailyStatsOpts)(isDarkMode), (0,_core_chartSettings_js__WEBPACK_IMPORTED_MODULE_11__.getCHistChartOpts)(isDarkMode)];
  }, [activeTab, isDarkMode]);
  const cHistData = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useMemo)(() => {
    if (activeTab !== 'charts') {
      return null;
    }
    return (0,_core_chartSettings_js__WEBPACK_IMPORTED_MODULE_11__.getCHistChartData)(cHistStats);
  }, [activeTab, cHistStats]);
  const onlineData = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useMemo)(() => {
    if (activeTab !== 'charts') {
      return null;
    }
    return (0,_core_chartSettings_js__WEBPACK_IMPORTED_MODULE_11__.getOnlineStatsData)(onlineStats, pHourlyStats);
  }, [activeTab, onlineStats, pHourlyStats]);
  const histData = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useMemo)(() => {
    if (activeTab !== 'charts') {
      return null;
    }
    return (0,_core_chartSettings_js__WEBPACK_IMPORTED_MODULE_11__.getHistChartData)(histStats);
  }, [activeTab, histStats]);
  const pDailyData = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useMemo)(() => {
    if (activeTab !== 'charts') {
      return null;
    }
    return (0,_core_chartSettings_js__WEBPACK_IMPORTED_MODULE_11__.getPDailyStatsData)(pDailyStats);
  }, [activeTab, pDailyStats]);
  const cPieData = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useMemo)(() => {
    if (activeTab !== 'countries') {
      return null;
    }
    return (0,_core_chartSettings_js__WEBPACK_IMPORTED_MODULE_11__.getCPieData)(dailyCRanking);
  }, [activeTab, dailyCRanking]);
  const cPieOpts = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useMemo)(() => {
    if (activeTab !== 'countries') {
      return null;
    }
    return (0,_core_chartSettings_js__WEBPACK_IMPORTED_MODULE_11__.getCPieOpts)();
  }, [activeTab]);
  const tables = {
    total: totalRanking,
    today: totalDailyRanking,
    factionsTotal: factionRanking,
    factionsToday: dailyFactionRanking,
    yesterday: prevTop
  };
  const availableTabs = Object.keys(tabNames);
  let content;
  if (tables[activeTab]) {
    const tableDescriptions = {
      total: "Oyuncu ba\u015F\u0131na at\u0131lan toplam piksel",
      today: "Oyuncu ba\u015F\u0131na at\u0131lan g\xFCnl\xFCk piksel",
      factionsTotal: "\xD6rg\xFCt ba\u015F\u0131na Toplam Piksel",
      factionsToday: "\xD6rg\xFCt ba\u015F\u0131na G\xFCnl\xFCk Piksel",
      yesterday: "D\xFCn En Y\xFCksek 10 Oyuncu"
    };
    const {
      rows,
      columnIds,
      types,
      uniqueColumnKey
    } = tables[activeTab];
    content = (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsxs)("div", {
      className: `statwin-${activeTab}`,
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("h3", {
        children: tableDescriptions[activeTab]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("div", {
        className: "statistics-table",
        children: rows.length ? (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)(_Table_jsx__WEBPACK_IMPORTED_MODULE_4__["default"], {
          rows: rows,
          columnIds: columnIds,
          types: types,
          uniqueColumnKey: uniqueColumnKey,
          sortColumnKey: 0
        }) : (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("p", {
          role: "status",
          children: "No ranking data available."
        })
      })]
    }, activeTab);
  } else if (activeTab === 'countries') {
    content = (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsxs)("div", {
      className: `statwin-${activeTab}`,
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)(_CooldownChanges_jsx__WEBPACK_IMPORTED_MODULE_12__["default"], {}), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("h3", {
        children: "\xDClke ba\u015F\u0131na at\u0131lan g\xFCnl\xFCk piksel"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("div", {
        className: "statistics-pie-chart",
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)(_utils_react_chartjs__WEBPACK_IMPORTED_MODULE_3__.Pie, {
          options: cPieOpts,
          data: cPieData
        })
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("div", {
        className: "statistics-table",
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsxs)("table", {
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("thead", {
            children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsxs)("tr", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("th", {
                children: "#"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("th", {
                children: "\xDClke"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsxs)("th", {
                children: ["Pixels\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("span", {
                  className: "c-last-hour",
                  children: "+son saat"
                })]
              })]
            })
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("tbody", {
            children: dailyCRanking.map((rank, ind) => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsxs)("tr", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("td", {
                children: ind + 1
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("td", {
                title: rank.cc,
                className: "tab-cc-cell",
                children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("img", {
                  alt: rank.cc,
                  src: (0,_utils_utag_js__WEBPACK_IMPORTED_MODULE_5__.cdn)`/cf/${rank.cc}.gif`
                })
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsxs)("td", {
                className: "c-num",
                children: [(0,_core_utils_js__WEBPACK_IMPORTED_MODULE_7__.numberToStringFull)(rank.px), cHourlyStats[rank.cc] > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsxs)("span", {
                  className: "c-last-hour",
                  children: ["\xA0+", (0,_core_utils_js__WEBPACK_IMPORTED_MODULE_7__.numberToString)(cHourlyStats[rank.cc])]
                })]
              })]
            }, rank.name || rank.cc))
          })]
        })
      }), !dailyCRanking.length && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("p", {
        role: "status",
        children: "No country statistics available."
      })]
    }, activeTab);
  } else if (activeTab === 'charts') {
    content = (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsxs)("div", {
      className: `statwin-${activeTab}`,
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("div", {
        className: "statistics-chart",
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)(_utils_react_chartjs__WEBPACK_IMPORTED_MODULE_3__.Line, {
          options: cHistOpts,
          data: cHistData
        })
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("div", {
        className: "statistics-chart",
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)(_utils_react_chartjs__WEBPACK_IMPORTED_MODULE_3__.Line, {
          options: onlineOpts,
          data: onlineData
        })
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("div", {
        className: "statistics-chart",
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)(_utils_react_chartjs__WEBPACK_IMPORTED_MODULE_3__.Line, {
          options: pDailyOpts,
          data: pDailyData
        })
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("div", {
        className: "statistics-chart",
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)(_utils_react_chartjs__WEBPACK_IMPORTED_MODULE_3__.Line, {
          options: histOpts,
          data: histData
        })
      })]
    }, activeTab);
  } else {
    content = (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("h3", {
      children: "Unavailable"
    });
  }
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsxs)("div", {
    className: "content statistics-content",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("nav", {
      className: "statistics-tabs",
      "aria-label": "Statistics sections",
      children: availableTabs.map(tab => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("button", {
        type: "button",
        className: activeTab === tab ? 'active' : '',
        "aria-pressed": activeTab === tab,
        onClick: () => setActiveTab(tab),
        children: tabNames[tab]
      }, tab))
    }), statsError && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsxs)("p", {
      className: "statistics-error",
      role: "alert",
      children: ["Could not load statistics:", " ", statsError, ' ', (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("button", {
        type: "button",
        onClick: loadStats,
        children: "Retry"
      })]
    }), statsLoading && lastStatsFetch === 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("p", {
      role: "status",
      children: "Loading statistics..."
    }), content, (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_13__.jsx)("p", {
      children: "S\u0131ralama her 5 dakikada bir g\xFCncellenir. G\xFCnl\xFCk s\u0131ralama UTC gece yar\u0131s\u0131nda s\u0131f\u0131rlan\u0131r."
    })]
  }, "factionpage");
};
/* harmony default export */ __webpack_exports__["default"] = ((0,preact_compat__WEBPACK_IMPORTED_MODULE_1__.memo)(Rankings));

/***/ }),

/***/ "./src/core/chartSettings.js":
/*!***********************************!*\
  !*** ./src/core/chartSettings.js ***!
  \***********************************/
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   getCHistChartData: function() { return /* binding */ getCHistChartData; },
/* harmony export */   getCHistChartOpts: function() { return /* binding */ getCHistChartOpts; },
/* harmony export */   getCPieData: function() { return /* binding */ getCPieData; },
/* harmony export */   getCPieOpts: function() { return /* binding */ getCPieOpts; },
/* harmony export */   getHistChartData: function() { return /* binding */ getHistChartData; },
/* harmony export */   getHistChartOpts: function() { return /* binding */ getHistChartOpts; },
/* harmony export */   getOnlineStatsData: function() { return /* binding */ getOnlineStatsData; },
/* harmony export */   getOnlineStatsOpts: function() { return /* binding */ getOnlineStatsOpts; },
/* harmony export */   getPDailyStatsData: function() { return /* binding */ getPDailyStatsData; },
/* harmony export */   getPDailyStatsOpts: function() { return /* binding */ getPDailyStatsOpts; }
/* harmony export */ });
/* harmony import */ var _utils_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! ./utils.js */ "./src/core/utils.js");

function getCHistChartOpts(isDarkMode) {
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    aspectRatio: 1.4,
    scales: {
      x: {
        grid: {
          drawBorder: false
        }
      },
      y: {
        grid: {
          drawBorder: false
        }
      }
    },
    interaction: {
      mode: 'index',
      intersect: false
    },
    plugins: {
      legend: {
        position: 'top'
      },
      title: {
        display: true,
        text: "En Y\xFCksek 10 \xDClke [piksel / g\xFCn]"
      }
    }
  };
  if (isDarkMode) {
    const sColor = '#e6e6e6';
    const lColor = '#656565';
    options.color = sColor;
    options.scales.x.ticks = {
      color: sColor
    };
    options.scales.x.grid.color = lColor;
    options.scales.y.ticks = {
      color: sColor
    };
    options.scales.y.grid.color = lColor;
    options.plugins.title.color = sColor;
  }
  return options;
}
function getCHistChartData(cHistStats) {
  const dataPerCountry = {};
  const labels = [];
  let ts = Date.now();
  let c = cHistStats.length;
  while (c) {
    const dAmount = cHistStats.length - c;
    c -= 1;
    // x label
    const date = new Date(ts);
    labels.unshift(`${date.getUTCMonth() + 1} / ${date.getUTCDate()}`);
    ts -= 1000 * 3600 * 24;
    // y data per country
    const dailyRanks = cHistStats[c];
    for (let i = 0; i < dailyRanks.length; i += 1) {
      const {
        cc,
        px
      } = dailyRanks[i];
      if (!dataPerCountry[cc]) {
        dataPerCountry[cc] = [];
      }
      const countryDat = dataPerCountry[cc];
      while (countryDat.length < dAmount) {
        countryDat.push(null);
      }
      countryDat.push(px);
    }
  }
  const countries = Object.keys(dataPerCountry);
  const datasets = countries.map(cc => {
    const color = (0,_utils_js__WEBPACK_IMPORTED_MODULE_0__.colorFromText)(`${cc}${cc}${cc}${cc}${cc}`);
    return {
      label: cc,
      data: dataPerCountry[cc],
      borderColor: color,
      backgroundColor: color
    };
  });
  return {
    labels,
    datasets
  };
}
function getOnlineStatsOpts(isDarkMode) {
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      x: {
        grid: {
          drawBorder: false
        }
      },
      A: {
        type: 'linear',
        position: 'left',
        grid: {
          drawBorder: false
        }
      },
      B: {
        type: 'linear',
        position: 'right',
        grid: {
          drawBorder: false
        }
      }
    },
    interaction: {
      mode: 'index',
      intersect: false
    },
    plugins: {
      legend: {
        display: false
      },
      title: {
        display: true,
        text: "Saatlik oyuncu ve piksel say\u0131s\u0131"
      }
    }
  };
  if (isDarkMode) {
    const sColor = '#e6e6e6';
    const lColor = '#656565';
    options.color = sColor;
    options.scales.x.ticks = {
      color: sColor
    };
    options.scales.x.grid.color = lColor;
    options.scales.A.ticks = {
      color: sColor
    };
    options.scales.A.grid.color = lColor;
    options.scales.B.ticks = {
      color: sColor
    };
    options.scales.B.grid.color = lColor;
    options.plugins.title.color = sColor;
  }
  return options;
}
function getOnlineStatsData(onlineStats, pHourlyStats) {
  const labels = [];
  const onData = [];
  const pxlData = [];
  let ts = Date.now();
  let c = Math.max(onlineStats.length, pHourlyStats.length);
  while (c) {
    c -= 1;
    const date = new Date(ts);
    const hours = date.getHours();
    const key = hours || `${date.getMonth() + 1} / ${date.getDate()}`;
    labels.unshift(String(key));
    ts -= 1000 * 3600;
    if (onlineStats.length > c) {
      onData.push(onlineStats[c]);
    } else {
      onData.push(null);
    }
    if (pHourlyStats.length > c) {
      pxlData.push(pHourlyStats[c]);
    } else {
      pxlData.push(null);
    }
  }
  return {
    labels,
    datasets: [{
      yAxisID: 'A',
      label: 'Players',
      data: onData,
      borderColor: '#3fadda',
      backgroundColor: '#3fadda'
    }, {
      yAxisID: 'B',
      label: 'Pixels',
      data: pxlData,
      borderColor: '#d067b6',
      backgroundColor: '#d067b6'
    }]
  };
}
function getHistChartOpts(isDarkMode) {
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    aspectRatio: 1.5,
    scales: {
      x: {
        grid: {
          drawBorder: false
        }
      },
      y: {
        grid: {
          drawBorder: false
        }
      }
    },
    interaction: {
      mode: 'nearest',
      axis: 'xy',
      intersect: false
    },
    plugins: {
      legend: {
        display: false
      },
      title: {
        display: true,
        text: "En Y\xFCksek 10 Oyuncu [piksel / g\xFCn]"
      }
    }
  };
  if (isDarkMode) {
    const sColor = '#e6e6e6';
    const lColor = '#656565';
    options.color = sColor;
    options.scales.x.ticks = {
      color: sColor
    };
    options.scales.x.grid.color = lColor;
    options.scales.y.ticks = {
      color: sColor
    };
    options.scales.y.grid.color = lColor;
    options.plugins.title.color = sColor;
  }
  return options;
}
function getHistChartData(histStats) {
  const {
    users,
    stats
  } = histStats;
  const dataPerUser = {};
  users.forEach(u => {
    dataPerUser[u.id] = {
      name: u.name,
      data: []
    };
  });
  const labels = [];
  let ts = Date.now();
  let c = stats.length;
  while (c) {
    const dAmount = stats.length - c;
    c -= 1;
    // x label
    ts -= 1000 * 3600 * 24;
    const date = new Date(ts);
    labels.unshift(`${date.getUTCMonth() + 1} / ${date.getUTCDate()}`);
    // y data per user
    const dailyRanks = stats[c];
    for (let i = 0; i < dailyRanks.length; i += 1) {
      const {
        id,
        px
      } = dailyRanks[i];
      const userDat = dataPerUser[id].data;
      while (userDat.length < dAmount) {
        userDat.push(null);
      }
      userDat.push(px);
    }
  }
  const userIds = Object.keys(dataPerUser);
  const datasets = userIds.map(id => {
    const {
      name,
      data
    } = dataPerUser[id];
    const color = (0,_utils_js__WEBPACK_IMPORTED_MODULE_0__.colorFromText)(name);
    return {
      label: name,
      data,
      borderColor: color,
      backgroundColor: color
    };
  });
  return {
    labels,
    datasets
  };
}
function getCPieOpts() {
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false
      },
      title: {
        display: false
      }
    }
  };
  return options;
}
function getCPieData(dailyCRanking) {
  const labels = [];
  const data = [];
  const backgroundColor = [];
  dailyCRanking.forEach(r => {
    const {
      cc,
      px
    } = r;
    labels.push(cc);
    data.push(px);
    const color = (0,_utils_js__WEBPACK_IMPORTED_MODULE_0__.colorFromText)(`${cc}${cc}${cc}${cc}${cc}`);
    backgroundColor.push(color);
  });
  return {
    labels,
    datasets: [{
      label: '# of Pixels',
      data,
      backgroundColor,
      borderWidth: 1
    }]
  };
}
function getPDailyStatsOpts(isDarkMode) {
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      x: {
        grid: {
          drawBorder: false
        }
      },
      y: {
        grid: {
          drawBorder: false
        }
      }
    },
    interaction: {
      mode: 'index',
      intersect: false
    },
    plugins: {
      legend: {
        display: false
      },
      title: {
        display: true,
        text: "G\xFCnl\xFCk at\u0131lan toplam piksel"
      }
    }
  };
  if (isDarkMode) {
    const sColor = '#e6e6e6';
    const lColor = '#656565';
    options.color = sColor;
    options.scales.x.ticks = {
      color: sColor
    };
    options.scales.x.grid.color = lColor;
    options.scales.y.ticks = {
      color: sColor
    };
    options.scales.y.grid.color = lColor;
    options.plugins.title.color = sColor;
  }
  return options;
}
function getPDailyStatsData(pDailyStats) {
  const labels = [];
  const data = [];
  let ts = Date.now();
  let c = pDailyStats.length;
  while (c) {
    c -= 1;
    ts -= 1000 * 3600 * 24;
    const date = new Date(ts);
    labels.unshift(`${date.getUTCMonth() + 1} / ${date.getUTCDate()}`);
    data.push(pDailyStats[c]);
  }
  return {
    labels,
    datasets: [{
      label: 'Pixels',
      data,
      borderColor: '#3fadda',
      backgroundColor: '#3fadda'
    }]
  };
}

/***/ }),

/***/ "./src/store/selectors/ranks.js":
/*!**************************************!*\
  !*** ./src/store/selectors/ranks.js ***!
  \**************************************/
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   selectStats: function() { return /* binding */ selectStats; }
/* harmony export */ });
/*
 * selectors for ranks
 */

const selectStats = state => [state.ranks.totalRanking, state.ranks.totalDailyRanking, state.ranks.factionRanking, state.ranks.dailyFactionRanking, state.ranks.dailyCRanking, state.ranks.prevTop, state.ranks.onlineStats, state.ranks.cHistStats, state.ranks.cHourlyStats, state.ranks.histStats, state.ranks.pDailyStats, state.ranks.pHourlyStats];

/***/ }),

/***/ "./src/utils/react-chartjs.js":
/*!************************************!*\
  !*** ./src/utils/react-chartjs.js ***!
  \************************************/
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Line: function() { return /* binding */ Line; },
/* harmony export */   Pie: function() { return /* binding */ Pie; }
/* harmony export */ });
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var chart_js__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! chart.js */ "./node_modules/chart.js/dist/chart.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/*
 * Preact Chart.js wrappers for Line and Pie charts
 */




function createChartComponent(type) {
  const ChartComponent = ({
    data,
    options
  }) => {
    const canvasRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
    const chartRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
    (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
      if (!canvasRef.current) return undefined;
      if (chartRef.current) {
        chartRef.current.destroy();
      }
      chartRef.current = new chart_js__WEBPACK_IMPORTED_MODULE_2__.Chart(canvasRef.current, {
        type,
        data: data || {
          labels: [],
          datasets: []
        },
        options: options || {}
      });
      return () => {
        if (chartRef.current) {
          chartRef.current.destroy();
          chartRef.current = null;
        }
      };
    }, [data, options]);
    return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_1__.jsx)("div", {
      className: "chart-canvas-wrap",
      style: {
        position: 'relative',
        width: '100%',
        height: '100%'
      },
      children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_1__.jsx)("canvas", {
        ref: canvasRef
      })
    });
  };
  return ChartComponent;
}
const Line = createChartComponent('line');
const Pie = createChartComponent('pie');

/***/ })

}]);