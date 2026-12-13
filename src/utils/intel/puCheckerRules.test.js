import test from 'node:test';
import assert from 'node:assert/strict';

import { buildPuCheckerVote, deriveTeacherLabel } from './puCheckerRules.js';

const v = (status, type) => ({ status, type });

test('one database alone never teaches the model', () => {
  assert.equal(deriveTeacherLabel([v('proxy', 'VPN')]), null);
  assert.equal(deriveTeacherLabel([v('proxy'), v('clean'), v('clean')]), null);
});

test('agreement produces a label', () => {
  assert.equal(deriveTeacherLabel([v('proxy', 'Residential'), v('proxy')]),
    'residential_proxy');
  assert.equal(deriveTeacherLabel([v('proxy', 'vpn'), v('proxy')]), 'vpn');
  assert.equal(deriveTeacherLabel([v('clean'), v('clean'), v('clean')]),
    'clean');
  assert.equal(deriveTeacherLabel(
    [v('context', 'Data Center'), v('context', 'hosting')],
  ), 'datacenter');
});

test('untrained model only observes in auto mode', () => {
  const result = {
    is_proxy: true, classification: 'vpn', model: { version: 'prior-1' },
  };
  assert.equal(buildPuCheckerVote(result).status, 'unavailable');
  assert.equal(buildPuCheckerVote(result, 'on').status, 'proxy');
  result.model.version = 'm-20261212T000000Z';
  assert.equal(buildPuCheckerVote(result).status, 'proxy');
});
