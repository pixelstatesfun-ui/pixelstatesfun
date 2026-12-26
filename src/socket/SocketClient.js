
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
import { decodeWarDeclarationEvent } from '../utils/warDeclaration.js';
import { decodePeaceAgreementEvent } from '../utils/peaceAgreement.js';
import { decodeRareDropEvent } from '../utils/inventoryAndChests.js';
import {
  buildChatViewChannelIds,
  normalizeChannelId,
} from '../utils/chatMessages.js';
import {
  DEFAULT_SOCKET_HEALTH_THRESHOLDS,
  computeReconnectDelayMs,
  evaluateSocketHealth,
  evaluateVisibilityResume,
  shouldProbeStalledPixelRequest,
  shouldReloadChunksOnOpen,
} from '../utils/tabSocketHealth.js';

class SocketClient {
  store = null;
  pixelTransferController = null;
  ws = null;
  /*
    * properties set in connect and open:
    * this.timeLastConnecting
    * this.timeLastClosing
    * this.timeLastPing
    * this.timeLastSent
    */
  readyState = WebSocket.CLOSED;
  timeLastClosing = 0;
  probeSentAt = 0;
  probeTimer = null;
  hiddenAt = null;
  wasDisconnectedAfterHidden = false;
  reconnectTimer = null;
  /* set by initialization */
  getRenderer;
  /* queues */
  #msgQueue = [];
  #reqQueue = [];
  /* chat channels we listen to, with ref counters */
  openChatChannels = new Map();
  lastSentChatViewIds = new Set();

  constructor() {
    console.log('Creating WebSocketClient');
    this.checkHealth = this.checkHealth.bind(this);
    this.onVisibilityChange = this.onVisibilityChange.bind(this);
    this.onWindowFocus = this.onWindowFocus.bind(this);
    this.onNetworkOnline = this.onNetworkOnline.bind(this);
    this.onPageShow = this.onPageShow.bind(this);

    setInterval(this.checkHealth, 2000);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.onWindowFocus);
      window.addEventListener('online', this.onNetworkOnline);
      window.addEventListener('pageshow', this.onPageShow);
    }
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

  isOpen() {
    return this.readyState === WebSocket.OPEN
      && this.ws?.readyState === WebSocket.OPEN;
  }

  isConnecting() {
    return this.readyState === WebSocket.CONNECTING
      && this.ws?.readyState === WebSocket.CONNECTING;
  }

  ensureConnected() {
    if (!this.store) {
      return;
    }
    if (this.isOpen()) {
      const now = Date.now();
      if (!this.probeSentAt && this.timeLastPing && now - this.timeLastPing >= 8000) {
        this.#sendHealthProbe(now);
      }
      return;
    }
    const connectingAge = Date.now() - (this.timeLastConnecting || 0);
    if (this.isConnecting()
      && connectingAge < DEFAULT_SOCKET_HEALTH_THRESHOLDS.connectingTimeoutMs
    ) {
      return;
    }
    this.reconnect();
  }

  onVisibilityChange() {
    if (typeof document === 'undefined') {
      return;
    }
    if (document.hidden) {
      this.hiddenAt = Date.now();
      return;
    }
    const hiddenDurationMs = this.hiddenAt ? Date.now() - this.hiddenAt : 0;
    this.hiddenAt = null;
    this.handleResume(hiddenDurationMs);
  }

  onWindowFocus() {
    if (typeof document !== 'undefined' && document.hidden) {
      return;
    }
    this.handleResume(0);
  }

  onNetworkOnline() {
    this.handleResume(5000);
  }

  onPageShow(event) {
    if (event?.persisted) {
      this.handleResume(60000);
    }
  }

  handleResume(hiddenDurationMs) {
    if (!this.store) {
      return;
    }
    const now = Date.now();
    const {
      action,
      nextProbeSentAt,
      shouldResyncChunks,
    } = evaluateVisibilityResume({
      now,
      readyState: this.readyState,
      timeLastPing: this.timeLastPing || 0,
      timeLastConnecting: this.timeLastConnecting || 0,
      hiddenDurationMs,
      probeSentAt: this.probeSentAt,
    });
    if (shouldResyncChunks) {
      this.wasDisconnectedAfterHidden = true;
    }
    if (action === 'reconnect') {
      this.reconnect();
    } else if (action === 'probe' && this.isOpen()) {
      this.#sendHealthProbe(now);
    } else {
      this.probeSentAt = nextProbeSentAt;
    }
  }

  #clearProbeTimer() {
    if (this.probeTimer) {
      clearTimeout(this.probeTimer);
      this.probeTimer = null;
    }
  }

  #sendHealthProbe(now = Date.now()) {
    if (!this.isOpen()) {
      return;
    }
    this.probeSentAt = now;
    this.timeLastSent = now;
    try {
      this.ws.send(dehydratePing());
    } catch {
      this.reconnect();
      return;
    }
    this.#clearProbeTimer();
    this.probeTimer = setTimeout(() => {
      this.probeTimer = null;
      this.checkHealth();
    }, DEFAULT_SOCKET_HEALTH_THRESHOLDS.probeGraceMs + 50);
  }

  #clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  #detachAndCloseSocket() {
    const oldWs = this.ws;
    this.ws = null;
    if (oldWs) {
      oldWs.onopen = null;
      oldWs.onmessage = null;
      oldWs.onclose = null;
      oldWs.onerror = null;
      try {
        if (oldWs.readyState === WebSocket.OPEN
          || oldWs.readyState === WebSocket.CONNECTING
        ) {
          oldWs.close();
        }
      } catch {
        // Ignore close errors on stale socket
      }
    }
  }

  connect() {
    this.#clearReconnectTimer();
    this.#clearProbeTimer();
    if (this.ws) {
      this.#detachAndCloseSocket();
    }
    this.readyState = WebSocket.CONNECTING;
    this.timeLastClosing = 0;
    this.probeSentAt = 0;
    this.timeLastConnecting = Date.now();
    const url = `${
      window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    }//${
      // eslint-disable-next-line max-len
      (window.ssv?.apiUrl) ? window.ssv.apiUrl.substring(window.ssv.apiUrl.indexOf('//') + 2) : window.location.host + (window.ssv?.basename || '')
    }/ws`;
    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.onOpen();
    };
    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      this.onMessage(event);
    };
    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.onClose(event);
    };
    ws.onerror = (err) => {
      if (this.ws !== ws) return;
      console.error('Socket encountered error, closing socket', err);
    };
  }

  checkHealth() {
    const now = Date.now();
    const isHidden = typeof document !== 'undefined' && Boolean(document.hidden);
    const { action, nextProbeSentAt } = evaluateSocketHealth({
      now,
      readyState: this.readyState,
      isHidden,
      timeLastPing: this.timeLastPing || 0,
      timeLastSent: this.timeLastSent || 0,
      timeLastConnecting: this.timeLastConnecting || 0,
      timeLastClosing: this.timeLastClosing || 0,
      probeSentAt: this.probeSentAt,
    });
    this.probeSentAt = nextProbeSentAt;

    if (action === 'close') {
      console.log('Server did not respond to health probe, recycling websocket');
      // Immediately detach and reconnect instead of waiting for TCP close
      // handshake on a half-open socket (which can stall 10-30s on CGNAT/ISPs).
      this.reconnect();
    } else if (action === 'reconnect') {
      console.log('WebSocket stuck connecting/closing, restarting connection');
      this.reconnect();
    } else if (action === 'probe' && this.isOpen()) {
      this.#sendHealthProbe(now);
    } else if (action === 'ping' && this.isOpen()) {
      this.send(dehydratePing());
      this.timeLastSent = now;
    }
  }

  sendWhenReady(msg, onSent = null) {
    /*
     * if websocket is closed, store messages and send
     * them later, once connection is established again.
     * Do NOT use this method for things that wouldn't be useful after reconnect
     */
    this.timeLastSent = Date.now();
    if (this.readyState === WebSocket.OPEN
      && this.ws?.readyState === WebSocket.OPEN
    ) {
      try {
        this.ws.send(msg);
        if (onSent) onSent();
        return null;
      } catch (err) {
        console.warn('WebSocket send failed, queueing until reconnect', err);
      }
    }
    console.log('Tried sending message when websocket was closed!');
    const queuedItem = { msg, onSent };
    this.#msgQueue.push(queuedItem);
    return queuedItem;
  }

  send(msg) {
    if (this.readyState === WebSocket.OPEN
      && this.ws?.readyState === WebSocket.OPEN
    ) {
      try {
        this.ws.send(msg);
      } catch (err) {
        console.warn('WebSocket send failed', err);
      }
    }
  }

  processMsgQueue() {
    while (this.#msgQueue.length > 0
      && this.readyState === WebSocket.OPEN
      && this.ws?.readyState === WebSocket.OPEN
    ) {
      const item = this.#msgQueue.shift();
      this.timeLastSent = Date.now();
      try {
        this.ws.send(item.msg);
      } catch (err) {
        this.#msgQueue.unshift(item);
        console.warn('WebSocket queue flush failed, keeping item queued', err);
        break;
      }
      if (item.onSent) item.onSent();
    }
  }

  #sendRequest(type, msg) {
    return new Promise((resolve, reject) => {
      const req = {
        type,
        sent: false,
        sentAt: 0,
        queuedItem: null,
        timerId: null,
        probeTimerId: null,
        resolve: (arg) => {
          clearTimeout(req.timerId);
          clearTimeout(req.probeTimerId);
          resolve(arg);
        },
        reject: (err) => {
          clearTimeout(req.timerId);
          clearTimeout(req.probeTimerId);
          reject(err);
        },
      };
      this.#reqQueue.push(req);
      req.timerId = setTimeout(() => {
        clearTimeout(req.probeTimerId);
        const pos = this.#reqQueue.indexOf(req);
        if (~pos) this.#reqQueue.splice(pos, 1);
        if (req.queuedItem) {
          const msgPos = this.#msgQueue.indexOf(req.queuedItem);
          if (~msgPos) this.#msgQueue.splice(msgPos, 1);
          req.queuedItem = null;
        }
        reject(new Error('Timeout'));
      }, 20000);
      req.queuedItem = this.sendWhenReady(msg, () => {
        req.sent = true;
        req.sentAt = Date.now();
        req.queuedItem = null;
        if (type === 'pu') {
          clearTimeout(req.probeTimerId);
          req.probeTimerId = setTimeout(() => {
            req.probeTimerId = null;
            const now = Date.now();
            if (shouldProbeStalledPixelRequest({
              now,
              readyState: this.readyState,
              requestSentAt: req.sentAt,
              timeLastPing: this.timeLastPing || 0,
              probeSentAt: this.probeSentAt,
            })) {
              this.#sendHealthProbe(now);
            }
          }, DEFAULT_SOCKET_HEALTH_THRESHOLDS.pixelAckProbeMs);
        }
      });
    });
  }

  #rejectInFlightRequests() {
    const remaining = [];
    for (let idx = 0; idx < this.#reqQueue.length; idx += 1) {
      const req = this.#reqQueue[idx];
      if (req.sent) {
        const err = new Error('SocketClosed');
        err.code = 'WS_CLOSED';
        req.reject(err);
      } else {
        remaining.push(req);
      }
    }
    this.#reqQueue = remaining;
  }

  onOpen() {
    const now = Date.now();
    if (shouldReloadChunksOnOpen({
      now,
      timeLastPing: this.timeLastPing || 0,
      wasDisconnectedAfterHidden: this.wasDisconnectedAfterHidden,
    })) {
      /* reload chunks after long disconnect or hidden-tab drop */
      this.store.dispatch(longTimeout());
      console.log('Reloading stale chunks after websocket disconnect.');
    }
    this.wasDisconnectedAfterHidden = false;
    this.timeLastClosing = 0;
    this.probeSentAt = 0;
    this.#clearProbeTimer();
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
    this.pixelTransferController?.onSocketOpen?.();
  }

  setCanvas(canvasId) {
    if (canvasId === null) {
      return;
    }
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

  sendChatView(extraChannelId = null) {
    const channelViews = this.store?.getState()?.chat?.channelViews;
    const channelIds = buildChatViewChannelIds(channelViews, extraChannelId);
    if (this.readyState === WebSocket.OPEN) {
      this.lastSentChatViewIds = new Set(channelIds);
      this.send(`cv,${JSON.stringify([
        Date.now(), channelIds,
      ])}`);
    }
  }

  isChatChannelRegistered(channelId) {
    return this.openChatChannels.has(channelId);
  }

  /*
   * Send pixel request
   * @param i, j chunk coordinates
   * @param pixel Array of [[offset, color],...]  pixels within chunk
   */
  sendPixelUpdate(i, j, pixels) {
    return this.#sendRequest('pu', dehydratePixelUpdate(i, j, pixels));
  }

  sendPixelBrushUpdate(i, j, offset, size, color) {
    return this.#sendRequest(
      'pu',
      dehydratePixelBrush(i, j, offset, size, color),
    );
  }

  sendPixelBrushBatchUpdate(stamps) {
    return this.#sendRequest('pu', dehydratePixelBrushBatch(stamps));
  }

  sendPixelTemplateBrushBatchUpdate(stamps) {
    return this.#sendRequest('pu', dehydratePixelTemplateBrushBatch(stamps));
  }

  sendChatMessage(message, channelId) {
    const normalizedChannelId = normalizeChannelId(channelId);
    if (
      this.readyState === WebSocket.OPEN
      && !this.lastSentChatViewIds.has(normalizedChannelId)
    ) {
      this.sendChatView(normalizedChannelId);
    }
    this.sendWhenReady(
      `ck,${JSON.stringify([message, normalizedChannelId])}`,
    );
  }

  sendChatTyping(channelId, isTyping) {
    this.send(`ct,${JSON.stringify([channelId, isTyping])}`);
  }

  sendCaptchaSolution(solution, captchaid, challengeSolution) {
    const args = [solution, captchaid];
    if (challengeSolution) {
      args.push(challengeSolution);
    }
    return this.#sendRequest('cs', `cs,${JSON.stringify(args)}`);
  }

  onMessage({ data: message }) {
    this.timeLastPing = Date.now();
    this.probeSentAt = 0;
    this.#clearProbeTimer();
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
          break;
        }
        const peaceAgreement = decodePeaceAgreementEvent(val);
        if (peaceAgreement) {
          window.dispatchEvent(new CustomEvent('factionpeaceagreed', {
            detail: peaceAgreement,
          }));
          break;
        }
        const rareDrop = decodeRareDropEvent(val);
        if (rareDrop) {
          window.dispatchEvent(new CustomEvent('raredropannounced', {
            detail: rareDrop,
          }));
          break;
        }
        this.store.dispatch(pAlert('Announcement', val, 'info'));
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
      case PIXEL_UPDATE_OP:
        if (this.pixelTransferController) {
          this.pixelTransferController.receivePixelUpdate(
            hydratePixelUpdate(data),
          );
        }
        break;
      case PIXEL_RETURN_OP: {
        const pos = this.#reqQueue.findIndex((q) => q.type === 'pu' && q.sent);
        if (~pos) {
          this.#reqQueue.splice(pos, 1)[0].resolve(hydratePixelReturn(data));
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
        const pos = this.#reqQueue.findIndex((q) => q.type === 'cs' && q.sent);
        if (~pos) {
          this.#reqQueue.splice(pos, 1)[0].resolve(hydrateCaptchaReturn(data));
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
    this.store.dispatch(socketClose());
    this.ws = null;
    this.readyState = WebSocket.CLOSED;
    this.timeLastClosing = 0;
    this.probeSentAt = 0;
    this.#clearProbeTimer();
    this.lastSentChatViewIds.clear();
    this.#rejectInFlightRequests();

    const isHidden = typeof document !== 'undefined' && Boolean(document.hidden);
    if (isHidden) {
      this.wasDisconnectedAfterHidden = true;
    }

    const timeout = computeReconnectDelayMs({
      now: Date.now(),
      timeLastConnecting: this.timeLastConnecting || 0,
      isHidden,
      wasDisconnectedAfterHidden: this.wasDisconnectedAfterHidden,
    });
    console.warn(
      `Socket is closed. Reconnect will be attempted in ${timeout} ms.`,
      e?.reason,
    );
    this.#clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, timeout);
  }

  reconnect() {
    if (!this.store) {
      return;
    }
    console.log('Restarting WebSocket');
    this.#clearReconnectTimer();
    this.#clearProbeTimer();
    this.readyState = WebSocket.CLOSING;
    this.timeLastClosing = Date.now();
    this.probeSentAt = 0;
    this.#detachAndCloseSocket();
    this.lastSentChatViewIds.clear();
    this.#rejectInFlightRequests();
    this.connect();
  }
}

export default new SocketClient();
