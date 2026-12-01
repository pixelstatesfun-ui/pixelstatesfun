
import {
  hydratePixelUpdate,
  hydratePixelReturn,
  hydrateOnlineCounter,
  hydrateCoolDown,
  hydrateCaptchaReturn,
  dehydrateRegCanvas,
  dehydrateRegChunk,
  dehydrateRegMChunks,
  dehydrateDeRegMChunks,
  dehydratePixelUpdate,
  dehydratePixelBrush,
  dehydratePixelBrushBatch,
  dehydratePixelTemplateBrushBatch,
  dehydratePing,
} from './packets/client.js';
import {
  PIXEL_UPDATE_OP,
  PIXEL_RETURN_OP,
  ONLINE_COUNTER_OP,
  COOLDOWN_OP,
  CHANGE_ME_OP,
  CAPTCHA_RETURN_OP,
  REFRESH_OP,
} from './packets/op.js';
import {
  socketOpen,
  longTimeout,
  socketClose,
  receiveOnline,
  receiveCoolDown,
  receiveChatMessage,
  deletePublicUserMessages,
  deleteUserChannelMessages,
  deleteMessages,
  deleteChannelMessages,
  receiveCooldownUpdate,
} from '../store/actions/socket.js';
import {
  pRefresh, pAlert, patchState,
} from '../store/actions/index.js';
import { fetchMe, notify } from '../store/actions/thunks.js';
import detectMalware from '../core/malwareDetection.js';
import { decodeWarDeclarationEvent } from '../utils/warDeclaration.js';
import {
  computeCooldownBlockDurationMs,
  extractPacketPixels,
  optimisticPixelTracker,
} from '../utils/brushPlacement.js';

class SocketClient {
  store = null;
  pixelTransferController = null;
  ws = null;
  /*
    * properties set in connect and open:
    * this.timeLastConnecting
    * this.timeLastPing
    * this.timeLastSent
    */
  readyState = WebSocket.CLOSED;
  /* set by initialization */
  getRenderer;
  /* queues */
  #msgQueue = [];
  #reqQueue = [];
  /* chat channels we listen to, with ref counters */
  openChatChannels = new Map();

  constructor() {
    console.log('Creating WebSocketClient');
    this.checkHealth = this.checkHealth.bind(this);
    setInterval(this.checkHealth, 2000);
    setInterval(() => {
      if (this.readyState === WebSocket.OPEN) {
        detectMalware(this);
      }
    }, 60000);
  }

  initialize(store, pixelTransferController, getRenderer) {
    this.store = store;
    if (pixelTransferController) {
      this.pixelTransferController = pixelTransferController;
    }
    if (getRenderer) {
      this.getRenderer = getRenderer;
    }
    return this.connect();
  }

  connect() {
    this.readyState = WebSocket.CONNECTING;
    if (this.ws) {
      console.log('WebSocket already open, not starting');
    }
    this.timeLastConnecting = Date.now();
    const url = `${
      window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    }//${
      // eslint-disable-next-line max-len
      (window.ssv?.apiUrl) ? window.ssv.apiUrl.substring(window.ssv.apiUrl.indexOf('//') + 2) : window.location.host + (window.ssv?.basename || '')
    }/ws`;
    this.ws = new WebSocket(url);
    this.ws.binaryType = 'arraybuffer';
    this.ws.onopen = this.onOpen.bind(this);
    this.ws.onmessage = this.onMessage.bind(this);
    this.ws.onclose = this.onClose.bind(this);
    this.ws.onerror = (err) => {
      console.error('Socket encountered error, closing socket', err);
    };
  }

  checkHealth() {
    if (this.readyState === WebSocket.OPEN) {
      const now = Date.now();
      if (now - 30000 > this.timeLastPing) {
        // server didn't send anything, probably dead
        console.log('Server is silent, killing websocket');
        this.readyState = WebSocket.CLOSING;
        this.ws.close();
      }
      if (now - 23000 > this.timeLastSent) {
        // make sure we send something at least all 25s
        this.send(dehydratePing());
        this.timeLastSent = now;
      }
    }
  }

  sendWhenReady(msg) {
    /*
     * if websocket is closed, store messages and send
     * them later, once connection is established again.
     * Do NOT use this method for things that wouldn't be useful after reconnect
     */
    this.timeLastSent = Date.now();
    if (this.readyState === WebSocket.OPEN) {
      this.ws.send(msg);
    } else {
      console.log('Tried sending message when websocket was closed!');
      this.#msgQueue.push(msg);
    }
  }

  send(msg) {
    if (this.readyState === WebSocket.OPEN) {
      this.ws.send(msg);
    }
  }

  processMsgQueue() {
    while (this.#msgQueue.length > 0) {
      this.sendWhenReady(this.#msgQueue.shift());
    }
  }

  onOpen() {
    const now = Date.now();
    if (this.timeLastPing && now - 1000 * 60 * 15 > this.timeLastPing) {
      /* if we were disconnected for more than 15 minutes, reload chunks */
      this.store.dispatch(longTimeout());
      console.log('Experience timeout longer than 15min on websocket.');
    }
    this.timeLastPing = now;
    this.timeLastSent = now;

    this.store.dispatch(socketOpen());
    this.readyState = WebSocket.OPEN;
    // register canvas
    this.send(dehydrateRegCanvas(
      this.store.getState().canvas.canvasId,
    ));
    // register chunks
    const chunkids = this.getRenderer?.().recChunkIds;
    if (chunkids?.length) {
      console.log(`Register ${chunkids.length} chunks`);
      this.send(dehydrateRegMChunks(chunkids));
    }
    // register chat channels
    this.sendChatView();
    // flush queue
    this.processMsgQueue();
    detectMalware(this);
  }

  setCanvas(canvasId) {
    if (canvasId === null) {
      return;
    }
    optimisticPixelTracker.reset();
    console.log(
      `Notify websocket server that we changed canvas to ${canvasId}`,
    );
    this.send(dehydrateRegCanvas(canvasId));
  }

  registerChunk(chunkid) {
    const buffer = dehydrateRegChunk(chunkid);
    if (this.readyState === WebSocket.OPEN) {
      this.send(buffer);
    }
  }

  deRegisterChunks(chunkids) {
    const buffer = dehydrateDeRegMChunks(chunkids);
    if (this.readyState === WebSocket.OPEN) {
      this.send(buffer);
    }
  }

  sendChatView() {
    const { channelViews } = this.store.getState().chat;
    if (this.readyState === WebSocket.OPEN) {
      this.send(`cv,${JSON.stringify([
        Date.now(), Object.keys(channelViews).map(Number),
      ])}`);
    }
  }

  isChatChannelRegistered(channelId) {
    return this.openChatChannels.has(channelId);
  }

  #applyRevertedPixels(canvasId, revertPixels) {
    if (!revertPixels?.length) {
      return;
    }
    const currentCanvasId = this.store?.getState()?.canvas?.canvasId;
    if (currentCanvasId !== canvasId) {
      return;
    }
    const renderer = this.getRenderer?.();
    if (renderer && typeof renderer.renderPixels === 'function') {
      renderer.renderPixels(revertPixels, false);
    }
  }

  #sendTrackedPixelRequest(kind, payload, buffer) {
    const canvasState = this.store?.getState()?.canvas;
    const canvasId = canvasState?.canvasId;
    const canvasSize = canvasState?.canvasSize;
    const packetPixels = extractPacketPixels(kind, payload, canvasSize);
    const reqId = optimisticPixelTracker.registerRequest(canvasId, packetPixels);

    return new Promise((resolve, reject) => {
      let id;
      const queueObj = ['pu', (arg) => {
        resolve(arg);
        clearTimeout(id);
        if (arg?.retCode === 9) {
          const blockMs = computeCooldownBlockDurationMs(
            arg,
            this.store?.getState(),
          );
          optimisticPixelTracker.setCooldownBlockedUntil(Date.now() + blockMs);
          this.getRenderer?.()?.controls?.gotCoolDownDelta?.(blockMs / 1000);
        }
        Promise.resolve().then(() => Promise.resolve().then(() => {
          const revertPixels = optimisticPixelTracker.resolveRequest(reqId, arg);
          this.#applyRevertedPixels(canvasId, revertPixels);
        }));
      }];
      this.#reqQueue.push(queueObj);
      id = setTimeout(() => {
        const pos = this.#reqQueue.indexOf(queueObj);
        if (~pos) this.#reqQueue.splice(pos, 1);
        const revertPixels = optimisticPixelTracker.resolveRequest(
          reqId,
          { retCode: -1, pxlCnt: 0 },
        );
        this.#applyRevertedPixels(canvasId, revertPixels);
        reject(new Error('Timeout'));
      }, 20000);
      this.sendWhenReady(buffer);
    });
  }

  /*
   * Send pixel request
   * @param i, j chunk coordinates
   * @param pixel Array of [[offset, color],...]  pixels within chunk
   */
  sendPixelUpdate(i, j, pixels) {
    return this.#sendTrackedPixelRequest(
      'single',
      { i, j, pixels },
      dehydratePixelUpdate(i, j, pixels),
    );
  }

  sendPixelBrushUpdate(i, j, offset, size, color) {
    return this.#sendTrackedPixelRequest(
      'brush',
      {
        i, j, offset, size, color,
      },
      dehydratePixelBrush(i, j, offset, size, color),
    );
  }

  sendPixelBrushBatchUpdate(stamps) {
    return this.#sendTrackedPixelRequest(
      'brush-batch',
      { stamps },
      dehydratePixelBrushBatch(stamps),
    );
  }

  sendPixelTemplateBrushBatchUpdate(stamps) {
    return this.#sendTrackedPixelRequest(
      'template-brush-batch',
      { stamps },
      dehydratePixelTemplateBrushBatch(stamps),
    );
  }

  sendChatMessage(message, channelId) {
    this.sendWhenReady(
      `ck,${JSON.stringify([message, channelId])}`,
    );
  }

  sendChatTyping(channelId, isTyping) {
    this.send(`ct,${JSON.stringify([channelId, isTyping])}`);
  }

  sendCaptchaSolution(solution, captchaid, challengeSolution) {
    return new Promise((resolve, reject) => {
      let id;
      const queueObj = ['cs', (arg) => {
        resolve(arg);
        clearTimeout(id);
      }];
      this.#reqQueue.push(queueObj);
      id = setTimeout(() => {
        const pos = this.#reqQueue.indexOf(queueObj);
        if (~pos) this.#reqQueue.splice(pos, 1);
        reject(new Error('Timeout'));
      }, 20000);
      const args = [solution, captchaid];
      if (challengeSolution) {
        args.push(challengeSolution);
      }
      this.sendWhenReady(`cs,${JSON.stringify(args)}`);
    });
  }

  onMessage({ data: message }) {
    try {
      if (typeof message === 'string') {
        this.onTextMessage(message);
      } else {
        this.onBinaryMessage(message);
      }
    } catch (err) {
      console.log(
        `An error occurred while parsing websocket message ${message}`,
        err,
      );
    }
  }

  onTextMessage(message) {
    const comma = message.indexOf(',');
    if (comma === -1) {
      return;
    }
    const key = message.slice(0, comma);
    const val = JSON.parse(message.slice(comma + 1));
    switch (key) {
      case 'ck':
        this.store.dispatch(receiveChatMessage(...val));
        break;
      case 'ct':
        window.dispatchEvent(new CustomEvent('chat-typing', {
          detail: val,
        }));
        break;
      case 'vn':
        this.store.dispatch(notify(val));
        break;
      case 'fcn':
        this.store.dispatch(notify(val.message));
        window.dispatchEvent(new Event('factionnapupdate'));
        break;
      case 'ps':
        /*
         * patch profile, an object that describes changes of the profile state
         */
        this.store.dispatch(patchState(...val));
        break;
      case 'dpum':
        this.store.dispatch(deletePublicUserMessages(val));
        break;
      case 'dmc':
        this.store.dispatch(deleteUserChannelMessages(...val));
        break;
      case 'dmm':
        this.store.dispatch(deleteMessages(...val));
        break;
      case 'dcc':
        this.store.dispatch(deleteChannelMessages(val));
        break;
      case 'an': {
        const warDeclaration = decodeWarDeclarationEvent(val);
        if (warDeclaration) {
          window.dispatchEvent(new CustomEvent('factionwardeclared', {
            detail: warDeclaration,
          }));
        } else {
          this.store.dispatch(pAlert('Announcement', val, 'info'));
        }
        break;
      }
      case 'cd':
        this.store.dispatch(receiveCooldownUpdate(val));
        break;
      default:
        // nothing
    }
  }

  onBinaryMessage(buffer) {
    if (buffer.byteLength === 0) return;
    const data = new DataView(buffer);
    const opcode = data.getUint8(0);

    this.timeLastPing = Date.now();

    switch (opcode) {
      case PIXEL_UPDATE_OP: {
        const pixelUpdate = hydratePixelUpdate(data);
        const canvasId = this.store?.getState()?.canvas?.canvasId;
        if (canvasId !== null && canvasId !== undefined && pixelUpdate) {
          optimisticPixelTracker.onServerPixelUpdate(
            canvasId,
            pixelUpdate.i,
            pixelUpdate.j,
            pixelUpdate.pixels,
          );
        }
        if (this.pixelTransferController) {
          this.pixelTransferController.receivePixelUpdate(pixelUpdate);
        }
        break;
      }
      case PIXEL_RETURN_OP: {
        const pos = this.#reqQueue.findIndex((q) => q[0] === 'pu');
        if (~pos) {
          this.#reqQueue.splice(pos, 1)[0][1](hydratePixelReturn(data));
        }
        break;
      }
      case ONLINE_COUNTER_OP:
        this.store.dispatch(receiveOnline(hydrateOnlineCounter(data)));
        break;
      case COOLDOWN_OP:
        this.store.dispatch(receiveCoolDown(hydrateCoolDown(data)));
        break;
      case CHANGE_ME_OP:
        console.log('Websocket requested api/me reload');
        this.store.dispatch(fetchMe());
        this.reconnect();
        break;
      case CAPTCHA_RETURN_OP: {
        const pos = this.#reqQueue.findIndex((q) => q[0] === 'cs');
        if (~pos) {
          this.#reqQueue.splice(pos, 1)[0][1](hydrateCaptchaReturn(data));
        }
        break;
      }
      case REFRESH_OP: {
        this.store.dispatch(pRefresh());
        break;
      }
      default:
        console.error(`Unknown op_code ${opcode} received`);
        break;
    }
  }

  onClose(e) {
    const canvasId = this.store?.getState()?.canvas?.canvasId;
    if (canvasId !== null && canvasId !== undefined) {
      const revertPixels = optimisticPixelTracker.revertAllPending(canvasId);
      this.#applyRevertedPixels(canvasId, revertPixels);
    }
    this.store.dispatch(socketClose());
    this.ws = null;
    this.readyState = WebSocket.CONNECTING;
    // reconnect in 1s if last connect was longer than 7s ago, else 5s
    const timeout = this.timeLastConnecting < Date.now() - 7000 ? 1000 : 5000;
    console.warn(
      `Socket is closed. Reconnect will be attempted in ${timeout} ms.`,
      e.reason,
    );
    setTimeout(() => this.connect(), timeout);
  }

  reconnect() {
    optimisticPixelTracker.reset();
    if (this.readyState === WebSocket.OPEN) {
      this.readyState = WebSocket.CLOSING;
      console.log('Restarting WebSocket');
      this.ws.onclose = null;
      this.ws.onmessage = null;
      this.ws.close();
      this.ws = null;
      this.connect();
    }
  }
}

export default new SocketClient();
