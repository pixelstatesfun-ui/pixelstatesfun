import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  NON_COOLDOWN_BLOCK_RETCODES,
  normalizeServerDrawResult,
  normalizeClientPixelReturn,
  getWsClosedRetryPlan,
} from './pixelReturnPolicy.js';
import userReducer from '../store/reducers/user.js';

test('normalizeServerDrawResult zeroes added coolDown on captcha dry-run (retCode 10)', () => {
  const result = normalizeServerDrawResult({
    retCode: 10,
    pxlCnt: 0,
    wait: 12000,
    coolDown: 4000,
    errorLater: 10,
  });

  assert.deepEqual(result, {
    retCode: 10,
    pxlCnt: 0,
    wait: 12000,
    coolDown: 0,
  });
});

test('normalizeServerDrawResult preserves wait and coolDown for real placed pixels', () => {
  const result = normalizeServerDrawResult({
    retCode: 0,
    pxlCnt: 4,
    wait: 16000,
    coolDown: 16000,
    errorLater: null,
  });

  assert.deepEqual(result, {
    retCode: 0,
    pxlCnt: 4,
    wait: 16000,
    coolDown: 16000,
  });
});

test('normalizeClientPixelReturn preserves existing wait and suppresses cooldown toast on captcha', () => {
  const normalized = normalizeClientPixelReturn({
    retCode: 10,
    wait: 35000,
    coolDownDisplaySeconds: 35,
    pxlCnt: 0,
  });

  assert.equal(normalized.retCode, 10);
  assert.equal(normalized.pxlCnt, 0);
  assert.equal(normalized.wait, 0);
  assert.equal(normalized.coolDownDisplaySeconds, 0);
  assert.equal(normalized.preserveWait, true);
  assert.ok(NON_COOLDOWN_BLOCK_RETCODES.has(10));
});

test('normalizeClientPixelReturn keeps cooldown data when pixels were actually placed', () => {
  const normalized = normalizeClientPixelReturn({
    retCode: 0,
    wait: 12500,
    coolDownDisplaySeconds: 4,
    pxlCnt: 1,
  });

  assert.equal(normalized.preserveWait, false);
  assert.equal(normalized.wait, 12500);
  assert.equal(normalized.coolDownDisplaySeconds, 4);
  assert.equal(normalized.pxlCnt, 1);
});

test('user reducer REC_SET_PXLS preserves existing wait timer when preserveWait is true', () => {
  const existingWait = Date.now() + 25000;
  const initialState = userReducer(undefined, { type: '@@INIT' });
  const stateWithStack = {
    ...initialState,
    wait: existingWait,
    coolDown: 4000,
  };

  const nextState = userReducer(stateWithStack, {
    type: 'REC_SET_PXLS',
    retCode: 10,
    wait: 99000,
    pxlCnt: 0,
    preserveWait: true,
  });

  assert.equal(nextState.wait, existingWait);
  assert.equal(nextState.coolDown, 4000);
});

test('user reducer REC_SET_PXLS updates wait timer on normal placement', () => {
  const initialState = userReducer(undefined, { type: '@@INIT' });
  const before = Date.now();
  const nextState = userReducer(initialState, {
    type: 'REC_SET_PXLS',
    retCode: 0,
    wait: 8000,
    pxlCnt: 1,
    preserveWait: false,
  });

  assert.ok(nextState.wait >= before + 7900);
  assert.equal(nextState.coolDown, initialState.coolDown);
});

test('getWsClosedRetryPlan backs off while disconnected and wakes quickly when open', () => {
  assert.deepEqual(
    getWsClosedRetryPlan({ attempts: 0, isSocketOpen: false }),
    { shouldRetry: true, delayMs: 1200 },
  );
  assert.deepEqual(
    getWsClosedRetryPlan({ attempts: 1, isSocketOpen: false }),
    { shouldRetry: true, delayMs: 2200 },
  );
  assert.deepEqual(
    getWsClosedRetryPlan({ attempts: 2, isSocketOpen: false }),
    { shouldRetry: true, delayMs: 3500 },
  );
  assert.deepEqual(
    getWsClosedRetryPlan({ attempts: 3, isSocketOpen: false }),
    { shouldRetry: false, delayMs: 0 },
  );
  assert.deepEqual(
    getWsClosedRetryPlan({ attempts: 0, isSocketOpen: true }),
    { shouldRetry: true, delayMs: 150 },
  );
});

test('Redis Lua dry-run paths preserve existingCd and return 0 added cooldown', () => {
  const luaDir = path.resolve(process.cwd(), 'src/data/redis/lua');
  const placePixelLua = fs.readFileSync(
    path.join(luaDir, 'placePixel.lua'),
    'utf8',
  );
  const placePixelBrushLua = fs.readFileSync(
    path.join(luaDir, 'placePixelBrush.lua'),
    'utf8',
  );

  assert.match(placePixelLua, /local existingCd = 0/);
  assert.match(placePixelLua, /if ARGV\[11\] ~= "0" then[\s\S]*ret\[3\] = existingCd[\s\S]*ret\[4\] = 0/);
  assert.match(placePixelBrushLua, /local existingCd = 0/);
  assert.match(placePixelBrushLua, /if ARGV\[11\] ~= "0" then[\s\S]*ret\[3\] = existingCd[\s\S]*ret\[4\] = 0[\s\S]*ret\[5\] = 0/);
});
