/*
 * creation of zoom tiles
 *
 */

import fs from 'fs';
import path from 'path';
import { Worker } from 'worker_threads';

import logger from './logger.js';
import canvases from './canvases.js';
import socketEvents from '../socket/socketEvents.js';

import { TILE_FOLDER } from './config.js';
import {
  TILE_SIZE,
  TILE_ZOOM_LEVEL,
} from './constants.js';
import { mod, getMaxTiledZoom } from './utils.js';
import { createDeduplicatedQueue } from '../utils/serverPerf.js';


const CanvasUpdaters = {};

/*
 * worker thread
 */
const worker = new Worker(path.resolve('workers', 'tilewriter.js'));

/*
 * queue of tasks that is worked on in FIFO (O(1) enqueue/dequeue)
 */
let taskQueue = [];
let taskQueueHead = 0;

function enqueueTask(task) {
  const isEmpty = taskQueueHead >= taskQueue.length;
  taskQueue.push(task);
  if (isEmpty) {
    worker.postMessage(task);
  }
}

worker.on('message', () => {
  if (taskQueueHead < taskQueue.length) {
    taskQueue[taskQueueHead] = undefined;
    taskQueueHead += 1;
  }
  if (taskQueueHead < taskQueue.length) {
    worker.postMessage(taskQueue[taskQueueHead]);
    if (taskQueueHead >= 64 && taskQueueHead * 2 >= taskQueue.length) {
      taskQueue = taskQueue.slice(taskQueueHead);
      taskQueueHead = 0;
    }
  } else {
    taskQueue.length = 0;
    taskQueueHead = 0;
  }
});

/*
 * every canvas gets an instance of this class
 */
class CanvasUpdater {
  TileLoadingQueues;
  id;
  canvas;
  firstZoomtileWidth;
  canvasTileFolder;

  constructor(id) {
    this.updateZoomlevelTiles = this.updateZoomlevelTiles.bind(this);

    this.TileLoadingQueues = [];
    this.id = id;
    this.canvas = canvases[id];
    this.canvasTileFolder = path.resolve(TILE_FOLDER, String(id));
    this.firstZoomtileWidth = this.canvas.size / TILE_SIZE / TILE_ZOOM_LEVEL;
    this.maxTiledZoom = getMaxTiledZoom(this.canvas.size);
  }

  /*
   * @param zoom tilezoomlevel to update
   */
  updateZoomlevelTiles(zoom) {
    const queue = this.TileLoadingQueues[zoom];
    if (typeof queue === 'undefined') return;

    const tile = queue.dequeue();
    if (typeof tile !== 'undefined') {
      const width = TILE_ZOOM_LEVEL ** zoom;
      const cx = mod(tile, width);
      const cy = Math.floor(tile / width);

      if (zoom === this.maxTiledZoom - 1) {
        enqueueTask({
          task: 'createZoomTileFromChunk',
          args: [
            this.id,
            this.canvas,
            this.canvasTileFolder,
            [cx, cy],
          ],
        });
      } else if (zoom !== this.maxTiledZoom) {
        enqueueTask({
          task: 'createZoomedTile',
          args: [
            this.canvas,
            this.canvasTileFolder,
            [zoom, cx, cy],
          ],
        });
      }

      if (zoom === 0) {
        enqueueTask({
          task: 'createTexture',
          args: [
            this.id,
            this.canvas,
            this.canvasTileFolder,
          ],
        });
      } else {
        const [ucx, ucy] = [cx, cy].map((z) => Math.floor(z / TILE_ZOOM_LEVEL));
        const upperTile = ucx + ucy * (TILE_ZOOM_LEVEL ** (zoom - 1));
        const upperQueue = this.TileLoadingQueues[zoom - 1];
        if (!upperQueue.enqueue(upperTile)) return;
        logger.info(`Tiling: Enqueued ${zoom - 1}, ${ucx}, ${ucy} for reload`);
      }
    }
  }

  /*
   * register changed chunk, queue corresponding tile to reload
   * @param chunk Chunk coordinates
   */
  registerChunkChange(chunk) {
    const queue = this.TileLoadingQueues[Math.max(this.maxTiledZoom - 1, 0)];
    if (typeof queue === 'undefined') return;

    const cx = Math.floor(chunk[0] / TILE_ZOOM_LEVEL);
    const cy = Math.floor(chunk[1] / TILE_ZOOM_LEVEL);
    const chunkOffset = cx + cy * this.firstZoomtileWidth;
    queue.enqueue(chunkOffset);
  }

  /*
   * initialize queues and start loops for updating tiles
   */
  initialize() {
    logger.info(`Tiling: Using folder ${this.canvasTileFolder}`);
    if (!fs.existsSync(path.resolve(this.canvasTileFolder, '0'))) {
      if (!fs.existsSync(this.canvasTileFolder)) {
        fs.mkdirSync(this.canvasTileFolder);
      }
      logger.warn(
        // eslint-disable-next-line max-len
        `Tiling: tiledir ${this.canvasTileFolder} empty, will initialize it, this can take some time`,
      );
      enqueueTask({
        task: 'initializeTiles',
        args: [
          this.id,
          this.canvas,
          this.canvasTileFolder,
          false,
        ],
      });
    }
    for (let c = 0; c < this.maxTiledZoom; c += 1) {
      this.TileLoadingQueues.push(createDeduplicatedQueue());
      const invZoom = this.maxTiledZoom - c;
      // eslint-disable-next-line max-len
      const timeout = TILE_ZOOM_LEVEL ** (2 * invZoom) * (6 / TILE_ZOOM_LEVEL ** 2) * 1000;
      logger.info(
        `Tiling: Set interval for zoomlevel ${c} update to ${timeout / 1000}`,
      );
      const startTimer = setTimeout(() => {
        const interval = setInterval(this.updateZoomlevelTiles, timeout, c);
        if (typeof interval.unref === 'function') interval.unref();
      }, Math.floor(Math.random() * timeout));
      if (typeof startTimer.unref === 'function') startTimer.unref();
    }
    if (this.maxTiledZoom === 0) {
      // in the case of canvasSize == 256
      this.TileLoadingQueues.push(createDeduplicatedQueue());
      const timeout = 5 * 60 * 1000;
      const startTimer = setTimeout(() => {
        const interval = setInterval(this.updateZoomlevelTiles, timeout, 0);
        if (typeof interval.unref === 'function') interval.unref();
      }, Math.floor(Math.random() * timeout));
      if (typeof startTimer.unref === 'function') startTimer.unref();
    }
  }
}

socketEvents.on('chunkUpdate', (canvasId, chunk) => {
  if (CanvasUpdaters[canvasId]) {
    CanvasUpdaters[canvasId].registerChunkChange(chunk);
  }
});

/*
 * starting update loops for canvases
 */
export default function startAllCanvasLoops() {
  if (!fs.existsSync(TILE_FOLDER)) fs.mkdirSync(TILE_FOLDER);
  const ids = Object.keys(canvases);
  for (let i = 0; i < ids.length; i += 1) {
    const id = parseInt(ids[i], 10);
    const canvas = canvases[id];
    if (!canvas.v) {
      // just 2D canvases
      const updater = new CanvasUpdater(id);
      updater.initialize();
      CanvasUpdaters[id] = updater;
    }
  }
}
