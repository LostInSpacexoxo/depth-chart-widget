import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDepthCurve } from '../dist/index.js';

test('normalizes and sorts before depth, clipping and inclusive liquidity bands', () => {
  const book = { bids: [['95', '5'], ['99.75', '2'], ['99.9', '1.1']], asks: [['100.25', '2'], ['100.1', '1.1']] };
  const curve = buildDepthCurve(book, { depth: 2, rangeBps: '10' });
  assert.equal(curve.midPrice, '100');
  assert.equal(curve.spread, '0.2');
  assert.equal(curve.spreadBps, '20');
  assert.deepEqual(curve.bids, [{price:'99.9', size:'1.1', cumulativeSize:'1.1', notional:'109.89', cumulativeNotional:'109.89', distanceBps:'-10'}]);
  assert.equal(curve.asks[0].distanceBps, '10');
  assert.deepEqual(curve.bands[0], {bps:25, bidSize:'3.1', askSize:'3.1', bidNotional:'309.39', askNotional:'310.61'});
  assert.equal(curve.maxCumulativeSize, '1.1');
  assert.equal(curve.maxCumulativeNotional, '110.11');
});
