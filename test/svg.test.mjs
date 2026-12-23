import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { buildDepthCurve, renderDepthSvg } from '../dist/index.js';
test('standalone SVG has labeled steps, areas, and a midpoint across themes and metrics', () => {
  const curve = buildDepthCurve({bids:[['90','2'],['80','1']],asks:[['110','1'],['120','2']]});
  const parser = new (new Window()).DOMParser();
  for (const theme of ['dark','light']) for (const metric of ['size','notional']) {
    const doc = parser.parseFromString(renderDepthSvg(curve,{theme,metric}),'image/svg+xml');
    assert.equal(doc.documentElement.localName,'svg');
    assert.equal(doc.querySelector('parsererror'),null);
    assert.equal(doc.querySelectorAll('path').length,4);
    assert.ok(doc.querySelector('[data-mid]'));
    assert.equal(doc.querySelector('svg').getAttribute('data-theme'),theme);
    assert.match(doc.querySelector('g[data-side="asks"] path').getAttribute('d'),/^M.* H.* V.* H.* V.*Z$/);
    assert.match(doc.documentElement.textContent,metric === 'size' ? /Cumulative BTC/ : /Cumulative USDT/);
  }
  assert.notEqual(renderDepthSvg(curve),renderDepthSvg(curve,{metric:'notional'}));
});
test('empty, clipped, single-level and one-sided books have finite SVG coordinates', () => {
  for (const bids of [[],[['99','1']]]) for (const asks of [[],[['101','2']]]) {
    const curve = buildDepthCurve({bids,asks},{rangeBps:10});
    assert.equal(curve.midPrice,bids.length && asks.length ? '100' : null);
    const svg = renderDepthSvg(curve);
    assert.doesNotMatch(svg,/NaN|Infinity|undefined/);
    if (!curve.asks.length && !curve.bids.length) assert.match(svg,/No levels in view/);
  }
});
