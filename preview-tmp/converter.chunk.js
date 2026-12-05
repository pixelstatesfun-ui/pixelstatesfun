"use strict";
(self["webpackChunkpixelstates"] = self["webpackChunkpixelstates"] || []).push([["converter"],{

/***/ "./src/components/windows/Converter.jsx":
/*!**********************************************!*\
  !*** ./src/components/windows/Converter.jsx ***!
  \**********************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! ../../store/react-redux/index.js */ "./src/store/react-redux/index.js");
/* harmony import */ var js_file_download__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! js-file-download */ "./node_modules/js-file-download/file-download.js");
/* harmony import */ var js_file_download__WEBPACK_IMPORTED_MODULE_2___default = /*#__PURE__*/__webpack_require__.n(js_file_download__WEBPACK_IMPORTED_MODULE_2__);
/* harmony import */ var _utils_imageFilters_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ../../utils/imageFilters.js */ "./src/utils/imageFilters.js");
/* harmony import */ var _utils_imageFiles_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ../../utils/imageFiles.js */ "./src/utils/imageFiles.js");
/* harmony import */ var _core_exportGPL_js__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! ../../core/exportGPL.js */ "./src/core/exportGPL.js");
/* harmony import */ var _utils_clipboard_js__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(/*! ../../utils/clipboard.js */ "./src/utils/clipboard.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/**
 * Converts images to canvas palettes
 */









function Converter() {
  const [canvasId, canvases, showHiddenCanvases] = (0,_store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_1__.useSelector)(state => [state.canvas.canvasId, state.canvas.canvases, state.gui.easterEgg], _store_react_redux_index_js__WEBPACK_IMPORTED_MODULE_1__.shallowEqual);
  const [selectedCanvas, selectCanvas] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(canvasId);
  const [inputImageCanvas, setInputImageCanvas] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [selectedStrategy, selectStrategy] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('Nearest');
  const [selectedColorDist, selectColorDist] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('Euclidean');
  const [selectedScaleKeepRatio, selectScaleKeepRatio] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);
  const [extraOpts, setExtraOpts] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({
    serpentine: true,
    minColorDistance: 0,
    GIMPerror: false
  });
  const [scaleData, setScaleData] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({
    enabled: false,
    width: 10,
    height: 10,
    aa: true
  });
  const [gridData, setGridData] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({
    enabled: false,
    light: false,
    offsetX: 0,
    offsetY: 0
  });
  const [extraRender, setExtraRender] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [gridRender, setGridRender] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [scalingRender, setScalingRender] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [conversionError, setConversionError] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [isConverting, setIsConverting] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const outputCanvasRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  const progressRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  const imageLoadRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(0);
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    if (!inputImageCanvas) {
      return undefined;
    }
    let active = true;
    const canvas = canvases[selectedCanvas];
    if (!canvas) {
      setConversionError("Choose a valid canvas before converting.");
      setIsConverting(false);
      return () => {
        active = false;
      };
    }
    const colors = canvas.cli ? canvas.colors.slice(canvas.cli) : canvas.colors;
    if (!colors?.length) {
      setConversionError("The selected canvas has no usable color palette.");
      setIsConverting(false);
      return () => {
        active = false;
      };
    }
    const convert = async () => {
      setConversionError('');
      setIsConverting(true);
      if (progressRef.current) progressRef.current.textContent = "Y\xFCkleniyor...";
      try {
        let image = inputImageCanvas;
        if (scaleData.enabled) {
          image = (0,_utils_imageFilters_js__WEBPACK_IMPORTED_MODULE_3__.scaleImage)(image, Number(scaleData.width), Number(scaleData.height), scaleData.aa);
        }
        image = await (0,_utils_imageFilters_js__WEBPACK_IMPORTED_MODULE_3__.quantizeImage)(colors, image, {
          strategy: selectedStrategy,
          colorDist: selectedColorDist,
          ...extraOpts,
          onProgress: progress => {
            if (active && progressRef.current) {
              progressRef.current.textContent = `Loading... ${Math.round(progress)} %`;
            }
          }
        });
        if (!active) return;
        if (gridData.enabled) {
          image = (0,_utils_imageFilters_js__WEBPACK_IMPORTED_MODULE_3__.addGrid)(image, gridData.light, gridData.offsetX, gridData.offsetY);
        }
        const output = outputCanvasRef.current;
        const context = output?.getContext('2d');
        if (!output || !context) {
          throw new Error("The converted image could not be displayed.");
        }
        output.width = image.width;
        output.height = image.height;
        context.drawImage(image, 0, 0);
        if (progressRef.current) progressRef.current.textContent = "Bitti";
      } catch (error) {
        if (active) {
          setConversionError(error.message || "Image conversion failed.");
          if (progressRef.current) {
            progressRef.current.textContent = "Conversion failed";
          }
        }
      } finally {
        if (active) setIsConverting(false);
      }
    };
    convert();
    return () => {
      active = false;
    };
  }, [selectedCanvas, inputImageCanvas, selectedStrategy, selectedColorDist, extraOpts, scaleData, gridData, canvases]);
  const {
    serpentine,
    minColorDistance,
    GIMPerror
  } = extraOpts;
  const {
    enabled: gridEnabled,
    light: gridLight,
    offsetX: gridOffsetX,
    offsetY: gridOffsetY
  } = gridData;
  const {
    enabled: scalingEnabled,
    width: scalingWidth,
    height: scalingHeight,
    aa: scalingAA
  } = scaleData;
  const showExtraOptions = selectedStrategy !== 'Nearest' && selectedStrategy !== 'Riemersma';
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    if (showExtraOptions) {
      setTimeout(() => setExtraRender(true), 10);
    }
  }, [showExtraOptions]);
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    if (gridEnabled) {
      setTimeout(() => setGridRender(true), 10);
    }
  }, [gridEnabled]);
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    if (scalingEnabled) {
      setTimeout(() => setScalingRender(true), 10);
    }
  }, [scalingEnabled]);
  const gimpLink = (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("a", {
    href: "https://www.gimp.org",
    children: "GIMP"
  });
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("div", {
    className: "content",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("h2", {
      children: "D\xF6n\xFC\u015Ft\xFCr\xFCc\xFC"
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("div", {
      children: ["Tuval Se\xE7", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("select", {
        value: selectedCanvas,
        onChange: e => {
          const sel = e.target;
          selectCanvas(sel.options[sel.selectedIndex].value);
        },
        children: Object.keys(canvases).map(canvas => canvases[canvas].v || canvases[canvas].hid && !showHiddenCanvases ? null : (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("option", {
          value: canvas,
          children: canvases[canvas].title
        }, canvas))
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("h3", {
      children: "Palet \u0130ndir"
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("div", {
      children: [[gimpLink, " i\xE7in palet"], ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        style: {
          display: 'inline'
        },
        onClick: () => {
          const canvas = canvases[selectedCanvas];
          const {
            title,
            desc,
            colors,
            cli = 0
          } = canvas;
          js_file_download__WEBPACK_IMPORTED_MODULE_2___default()((0,_core_exportGPL_js__WEBPACK_IMPORTED_MODULE_5__["default"])(title, desc, colors.slice(cli)), `Pixelplanet${title}.gpl`);
        },
        children: "Download"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("h3", {
      children: "Resim D\xF6n\xFC\u015Ft\xFCr\xFCc\xFCs\xFC"
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
      children: "Bir \xE7izimi tuval renklerine \xE7evir"
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
      type: "file",
      accept: "image/*",
      onChange: async evt => {
        const [file] = evt.currentTarget.files || [];
        if (!file) return;
        imageLoadRef.current += 1;
        const currentLoad = imageLoadRef.current;
        setConversionError('');
        setIsConverting(false);
        try {
          const imageData = await (0,_utils_imageFiles_js__WEBPACK_IMPORTED_MODULE_4__.fileToCanvas)(file);
          if (currentLoad !== imageLoadRef.current) return;
          setInputImageCanvas(null);
          setScaleData({
            enabled: false,
            width: imageData.width,
            height: imageData.height,
            aa: true
          });
          setInputImageCanvas(imageData);
        } catch (error) {
          if (currentLoad === imageLoadRef.current) {
            setConversionError(error.message || "Could not load this image.");
          }
        }
      }
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
      children: ["Strateji se\xE7", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("select", {
        value: selectedStrategy,
        onChange: e => {
          const sel = e.target;
          selectStrategy(sel.options[sel.selectedIndex].value);
        },
        children: _utils_imageFilters_js__WEBPACK_IMPORTED_MODULE_3__.ImageQuantizerKernels.map(strat => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("option", {
          value: strat,
          children: strat
        }, strat))
      })]
    }), (showExtraOptions || extraRender) && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("div", {
      className: showExtraOptions && extraRender ? 'convBox show' : 'convBox',
      onTransitionEnd: () => {
        if (!showExtraOptions) setExtraRender(false);
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
        style: {
          fontHeight: 16
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
          type: "checkbox",
          checked: serpentine,
          onChange: e => {
            setExtraOpts({
              ...extraOpts,
              serpentine: e.target.checked
            });
          }
        }), "Serpantin"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("span", {
        children: ["Minimum Renk Fark\u0131", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
          type: "number",
          step: "1",
          min: "0",
          max: "100",
          style: {
            width: '4em'
          },
          value: minColorDistance,
          onChange: e => {
            setExtraOpts({
              ...extraOpts,
              minColorDistance: e.target.value
            });
          }
        }), "\xA0"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
        style: {
          fontHeight: 16
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
          type: "checkbox",
          checked: GIMPerror,
          onChange: e => {
            setExtraOpts({
              ...extraOpts,
              GIMPerror: e.target.checked
            });
          }
        }), "GIMP gibi hesapla"]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
      children: ["Renk Modu Se\xE7", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("select", {
        value: selectedColorDist,
        onChange: e => {
          const sel = e.target;
          selectColorDist(sel.options[sel.selectedIndex].value);
        },
        children: _utils_imageFilters_js__WEBPACK_IMPORTED_MODULE_3__.ColorDistanceCalculators.map(strat => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("option", {
          value: strat,
          children: strat
        }, strat))
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
      style: {
        fontHeight: 16
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
        type: "checkbox",
        checked: gridEnabled,
        onChange: e => {
          setGridData({
            ...gridData,
            enabled: e.target.checked
          });
        }
      }), "Izgara ekle (e\u011Fer 1:1 bir \u015Fablon istiyorsan\u0131z bu se\xE7ene\u011Fi kapat\u0131n)"]
    }), (gridEnabled || gridRender) && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("div", {
      className: gridEnabled && gridRender ? 'convBox show' : 'convBox',
      onTransitionEnd: () => {
        if (!gridEnabled) setGridRender(false);
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
        style: {
          fontHeight: 16
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
          type: "checkbox",
          checked: gridLight,
          onChange: e => {
            setGridData({
              ...gridData,
              light: e.target.checked
            });
          }
        }), "Beyaz Izgara"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("span", {
        children: ["Ofset", " X:\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
          type: "number",
          step: "1",
          min: "0",
          max: "10",
          style: {
            width: '2em'
          },
          value: gridOffsetX,
          onChange: e => {
            setGridData({
              ...gridData,
              offsetX: e.target.value
            });
          }
        }), "\xA0"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("span", {
        children: ["Ofset", " Y:\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
          type: "number",
          step: "1",
          min: "0",
          max: "10",
          style: {
            width: '2em'
          },
          value: gridOffsetY,
          onChange: e => {
            setGridData({
              ...gridData,
              offsetY: e.target.value
            });
          }
        })]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
      style: {
        fontHeight: 16
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
        type: "checkbox",
        checked: scalingEnabled,
        onChange: e => {
          setScaleData({
            ...scaleData,
            enabled: e.target.checked
          });
        }
      }), "Resim \xD6l\xE7\xFCs\xFC"]
    }), (scalingEnabled || scalingRender) && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("div", {
      className: scalingEnabled && scalingRender ? 'convBox show' : 'convBox',
      onTransitionEnd: () => {
        if (!scalingEnabled) setScalingRender(false);
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("span", {
        children: ["Geni\u015Flik", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
          type: "number",
          step: "1",
          min: "1",
          max: "1024",
          style: {
            width: '3em'
          },
          value: scalingWidth,
          onChange: e => {
            const newWidth = e.target.value > 1024 ? 1024 : e.target.value;
            if (!newWidth) return;
            if (selectedScaleKeepRatio && inputImageCanvas) {
              const ratio = inputImageCanvas.width / inputImageCanvas.height;
              const newHeight = Math.round(newWidth / ratio);
              if (newHeight <= 0) return;
              setScaleData({
                ...scaleData,
                width: newWidth,
                height: newHeight
              });
              return;
            }
            setScaleData({
              ...scaleData,
              width: newWidth
            });
          }
        }), "\xA0"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("span", {
        children: ["Y\xFCkseklik", ":\xA0", (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
          type: "number",
          step: "1",
          min: "1",
          max: "1024",
          style: {
            width: '3em'
          },
          value: scalingHeight,
          onChange: e => {
            const nuHeight = e.target.value > 1024 ? 1024 : e.target.value;
            if (!nuHeight) return;
            if (selectedScaleKeepRatio && inputImageCanvas) {
              const ratio = inputImageCanvas.width / inputImageCanvas.height;
              const nuWidth = Math.round(ratio * nuHeight);
              if (nuWidth <= 0) return;
              setScaleData({
                ...scaleData,
                width: nuWidth,
                height: nuHeight
              });
              return;
            }
            setScaleData({
              ...scaleData,
              height: nuHeight
            });
          }
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
        style: {
          fontHeight: 16
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
          type: "checkbox",
          checked: selectedScaleKeepRatio,
          onChange: e => {
            selectScaleKeepRatio(e.target.checked);
          }
        }), "Oran\u0131 Koru"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("p", {
        style: {
          fontHeight: 16
        },
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("input", {
          type: "checkbox",
          checked: scalingAA,
          onChange: e => {
            setScaleData({
              ...scaleData,
              aa: e.target.checked
            });
          }
        }), "Kenar Yumu\u015Fatma"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        onClick: () => {
          if (inputImageCanvas) {
            setScaleData({
              ...scaleData,
              width: inputImageCanvas.width,
              height: inputImageCanvas.height
            });
          }
        },
        children: "S\u0131f\u0131rla"
      })]
    }), inputImageCanvas ? (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsxs)("div", {
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
        ref: progressRef,
        "aria-live": "polite",
        children: "..."
      }), conversionError && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
        className: "errormessage",
        role: "alert",
        children: conversionError
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("p", {
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("canvas", {
          ref: outputCanvasRef,
          style: {
            width: '80%',
            imageRendering: 'crisp-edges'
          }
        })
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        disabled: isConverting,
        onClick: () => {
          const output = outputCanvasRef.current;
          if (!output) return;
          output.toBlob(blob => {
            if (blob) {
              js_file_download__WEBPACK_IMPORTED_MODULE_2___default()(blob, 'ppfunconvert.png');
            } else {
              setConversionError("Could not create the converted image file.");
            }
          });
        },
        children: "\u015Eablonu \u0130ndir"
      }), typeof ClipboardItem === 'undefined' ? null : (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_7__.jsx)("button", {
        type: "button",
        disabled: isConverting,
        onClick: () => {
          if (outputCanvasRef.current) {
            (0,_utils_clipboard_js__WEBPACK_IMPORTED_MODULE_6__.copyCanvasToClipboard)(outputCanvasRef.current);
          }
        },
        children: "Panoya Kopyala"
      })]
    }) : null]
  });
}
/* harmony default export */ __webpack_exports__["default"] = (Converter);

/***/ }),

/***/ "./src/core/exportGPL.js":
/*!*******************************!*\
  !*** ./src/core/exportGPL.js ***!
  \*******************************/
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/*
 * export palette in gimp format
 */

function appendNumberText(number) {
  let appendStr = `${number} `;
  if (number < 10) appendStr += '  ';else if (number < 100) appendStr += ' ';
  return appendStr;
}
function appendHexColorText(clr) {
  let appendStr = ' #';
  clr.forEach(z => {
    if (z < 16) appendStr += '0';
    appendStr += z.toString(16);
  });
  return appendStr;
}
function printGIMPPalette(title, description, colors) {
  let text = `GIMP Palette
#Palette Name: Pixelplanet${title}
#Description: ${description}
#Colors: ${colors.length}`;
  colors.forEach(clr => {
    text += '\n';
    clr.forEach(z => {
      text += appendNumberText(z);
    });
    text += appendHexColorText(clr);
  });
  return text;
}
/* harmony default export */ __webpack_exports__["default"] = (printGIMPPalette);

/***/ }),

/***/ "./src/utils/imageFiles.js":
/*!*********************************!*\
  !*** ./src/utils/imageFiles.js ***!
  \*********************************/
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   bufferToCanvas: function() { return /* binding */ bufferToCanvas; },
/* harmony export */   canvasToBas64PNG: function() { return /* binding */ canvasToBas64PNG; },
/* harmony export */   canvasToBuffer: function() { return /* binding */ canvasToBuffer; },
/* harmony export */   fileToCanvas: function() { return /* binding */ fileToCanvas; },
/* harmony export */   imageToCanvas: function() { return /* binding */ imageToCanvas; }
/* harmony export */ });
/**
 * function relating image and files
 */

/*
 * read image element into canvas
 * @param img image element
 * @return canvas
 */
function imageToCanvas(img) {
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const context = canvas.getContext('2d');
  context.drawImage(img, 0, 0);
  return canvas;
}

/*
 * read File object into canvas
 * @param file
 * @return HTMLCanvas
 */
function fileToCanvas(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        resolve(imageToCanvas(img));
      };
      img.onerror = error => reject(error);
      img.src = fr.result;
    };
    fr.onerror = error => reject(error);
    fr.readAsDataURL(file);
  });
}

/*
 * read fimage file from arraybuffer into canvas
 * @param Buffer
 * @param type mimetype
 * @return HTMLCanvas
 */
function bufferToCanvas(buffer, type) {
  const blob = new Blob([buffer], {
    type
  });
  return fileToCanvas(blob);
}

/*
 * read canvas into arraybuffer
 * @param canvas
 * @param type optional, defaults to image/png
 * @return buffer
 */
function canvasToBuffer(canvas, type) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      blob.arrayBuffer().then(resolve).catch(reject);
    }, type);
  });
}

/*
 * convert canvas into base64 encoded png
 * @param canvas
 * @return base64
 */
function canvasToBas64PNG() {}

/***/ }),

/***/ "./src/utils/imageFilters.js":
/*!***********************************!*\
  !*** ./src/utils/imageFilters.js ***!
  \***********************************/
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   ColorDistanceCalculators: function() { return /* binding */ ColorDistanceCalculators; },
/* harmony export */   ImageQuantizerKernels: function() { return /* binding */ ImageQuantizerKernels; },
/* harmony export */   addGrid: function() { return /* binding */ addGrid; },
/* harmony export */   quantizeImage: function() { return /* binding */ quantizeImage; },
/* harmony export */   scaleImage: function() { return /* binding */ scaleImage; }
/* harmony export */ });
/* harmony import */ var image_q__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! image-q */ "./node_modules/image-q/dist/esm/image-q.mjs");
/**
 * Basic image manipulation and quantization
 */



/*
 * available color distance calculators
 */
const ColorDistanceCalculators = ['Euclidean', 'Manhattan', 'CIEDE2000', 'CIE94Textiles', 'CIE94GraphicArts', 'EuclideanBT709NoAlpha', 'EuclideanBT709', 'ManhattanBT709', 'CMetric', 'PNGQuant', 'ManhattanNommyde'];

/*
 * available dithers
 */
const ImageQuantizerKernels = ['Nearest', 'Riemersma', 'FloydSteinberg', 'FalseFloydSteinberg', 'Stucki', 'Atkinson', 'Jarvis', 'Burkes', 'Sierra', 'TwoSierra', 'SierraLite'];
function addGrid(imgCanvas, lightGrid, offsetX, offsetY) {
  const {
    width,
    height
  } = imgCanvas;
  const can = document.createElement('canvas');
  const ctx = can.getContext('2d');
  can.width = width * 5;
  can.height = height * 5;
  ctx.imageSmoothingEnabled = false;
  ctx.mozImageSmoothingEnabled = false;
  ctx.webkitImageSmoothingEnabled = false;
  ctx.msImageSmoothingEnabled = false;
  ctx.save();
  ctx.scale(5.0, 5.0);
  ctx.drawImage(imgCanvas, 0, 0);
  ctx.restore();
  ctx.fillStyle = lightGrid ? '#DDDDDD' : '#222222';
  for (let i = 0; i <= width; i += 1) {
    const thick = (i + offsetX * 1) % 10 === 0 ? 2 : 1;
    ctx.fillRect(i * 5, 0, thick, can.height);
  }
  for (let j = 0; j <= height; j += 1) {
    const thick = (j + offsetY * 1) % 10 === 0 ? 2 : 1;
    ctx.fillRect(0, j * 5, can.width, thick);
  }
  return can;
}
function scaleImage(imgCanvas, width, height, doAA) {
  const can = document.createElement('canvas');
  can.width = width;
  can.height = height;
  const ctxo = can.getContext('2d');
  const scaleX = width / imgCanvas.width;
  const scaleY = height / imgCanvas.height;
  if (doAA) {
    // scale with canvas for antialiasing
    ctxo.save();
    ctxo.scale(scaleX, scaleY);
    ctxo.drawImage(imgCanvas, 0, 0);
    ctxo.restore();
  } else {
    // scale manually
    const ctxi = imgCanvas.getContext('2d');
    const imdi = ctxi.getImageData(0, 0, imgCanvas.width, imgCanvas.height);
    const imdo = ctxo.createImageData(width, height);
    const {
      data: datai
    } = imdi;
    const {
      data: datao
    } = imdo;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let posi = (Math.round(x / scaleX) + Math.round(y / scaleY) * imgCanvas.width) * 4;
        let poso = (x + y * width) * 4;
        datao[poso++] = datai[posi++];
        datao[poso++] = datai[posi++];
        datao[poso++] = datai[posi++];
        datao[poso] = datai[posi];
      }
    }
    ctxo.putImageData(imdo, 0, 0);
  }
  return can;
}

/*
 * converts pointContainer to HTMLCanvas
 * @param pointContainer
 * @return HTMLCanvas
 */
function createCanvasFromPointContainer(pointContainer) {
  const width = pointContainer.getWidth();
  const height = pointContainer.getHeight();
  const data = pointContainer.toUint8Array();
  const can = document.createElement('canvas');
  can.width = width;
  can.height = height;
  const ctx = can.getContext('2d');
  const idata = ctx.createImageData(width, height);
  idata.data.set(data);
  ctx.putImageData(idata, 0, 0);
  return can;
}

/*
 * quantizes point container
 * @param colors Array of [r, g, b] color Arrays
 * @param pointContainer pointContainer of input image
 * @param opts Object with configuration:
 *    strategy: String of dithering strategy (ImageQuantizerKernels)
 *    colorDist: String of color distance calc (ColorDistanceCalculators)
 *    onProgress: function that gets called with integer of progress percentage
 *  and only available for not Nearest or Riemersma
 *    serpentine: type of dithering
 *    minColorDistance: minimal distance on which we start to dither
 *    GIMPerror: calculate error like GIMP
 * @return Promise that resolves to HTMLCanvasElement of output image
 */
function quantizePointContainer(colors, pointContainer, opts) {
  const strategy = opts.strategy || 'Nearest';
  const colorDist = opts.colorDist || 'Euclidean';
  return new Promise((resolve, reject) => {
    // create palette
    const palette = new image_q__WEBPACK_IMPORTED_MODULE_0__.utils.Palette();
    palette.add(image_q__WEBPACK_IMPORTED_MODULE_0__.utils.Point.createByRGBA(0, 0, 0, 0));
    for (let i = 0; i < colors.length; i += 1) {
      const [r, g, b] = colors[i];
      const point = image_q__WEBPACK_IMPORTED_MODULE_0__.utils.Point.createByRGBA(r, g, b, 255);
      palette.add(point);
    }
    // construct color distance calculator
    let distCalc;
    switch (colorDist) {
      case 'Euclidean':
        {
          distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.Euclidean();
          break;
        }
      case 'Manhattan':
        {
          distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.Manhattan();
          break;
        }
      case 'CIEDE2000':
        {
          distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.CIEDE2000();
          break;
        }
      case 'CIE94Textiles':
        {
          distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.CIE94Textiles();
          break;
        }
      case 'CIE94GraphicArts':
        {
          distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.CIE94GraphicArts();
          break;
        }
      case 'EuclideanBT709NoAlpha':
        {
          distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.EuclideanBT709NoAlpha();
          break;
        }
      case 'EuclideanBT709':
        {
          distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.EuclideanBT709();
          break;
        }
      case 'ManhattanBT709':
        {
          distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.ManhattanBT709();
          break;
        }
      case 'CMetric':
        {
          distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.CMetric();
          break;
        }
      case 'PNGQuant':
        {
          distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.PNGQuant();
          break;
        }
      case 'ManhattanNommyde':
        {
          distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.ManhattanNommyde();
          break;
        }
      default:
        distCalc = new image_q__WEBPACK_IMPORTED_MODULE_0__.distance.Euclidean();
    }
    // could be needed for some reason sometimes
    // eslint-disable-next-line no-underscore-dangle
    if (distCalc._setDefaults) distCalc._setDefaults();
    // construct image quantizer
    let imageQuantizer;
    if (strategy === 'Nearest') {
      imageQuantizer = new image_q__WEBPACK_IMPORTED_MODULE_0__.image.NearestColor(distCalc);
    } else if (strategy === 'Riemersma') {
      imageQuantizer = new image_q__WEBPACK_IMPORTED_MODULE_0__.image.ErrorDiffusionRiemersma(distCalc);
    } else {
      // minColorDistance is a percentage
      let minColorDistance = 0;
      // eslint-disable-next-line no-prototype-builtins
      if (opts.hasOwnProperty('minColorDistance')) {
        const mcdNumber = Number(opts.minColorDistance);
        if (!Number.isNaN(mcdNumber)) {
          minColorDistance = mcdNumber / 100 * 0.2;
        }
      }
      imageQuantizer = new image_q__WEBPACK_IMPORTED_MODULE_0__.image.ErrorDiffusionArray(distCalc, image_q__WEBPACK_IMPORTED_MODULE_0__.image.ErrorDiffusionArrayKernel[strategy],
      // eslint-disable-next-line no-prototype-builtins
      opts.hasOwnProperty('serpentine') ? opts.serpentine : true, minColorDistance, !!opts.GIMPerror);
    }
    // quantize
    const iterator = imageQuantizer.quantize(pointContainer, palette);
    const next = () => {
      try {
        const result = iterator.next();
        if (result.done) {
          resolve(createCanvasFromPointContainer(pointContainer));
        } else {
          if (result.value.pointContainer) {
            pointContainer = result.value.pointContainer;
          }
          if (opts.onProgress) {
            opts.onProgress(Math.floor(25 + result.value.progress * 3 / 4));
          }
          setTimeout(next, 0);
        }
      } catch (error) {
        reject(error);
      }
    };
    setTimeout(next, 0);
  });
}

/*
 * quantize HTMLCanvas to palette
 * see quantizePointContainer for parameter meanings
 */
function quantizeImage(colors, imageCanvas, opts) {
  const pointContainer = image_q__WEBPACK_IMPORTED_MODULE_0__.utils.PointContainer.fromHTMLCanvasElement(imageCanvas);
  return quantizePointContainer(colors, pointContainer, opts);
}

/***/ })

}]);