import test from 'node:test';
import assert from 'node:assert/strict';
import { createBookReader, parseWire } from '../dist/adapters.js';
import { buildDepthCurve, normalize } from '../dist/curve.js';

// Feed wire-shaped envelopes through the installed SDKs' real HTTP transforms.
const bids = [[97,9],[99.75,4],[99.9,2]], asks = [[103,9],[100.25,4],[100.1,2]];
const plain = {bids, asks};
function book(map) { return {bids:bids.map(map), asks:asks.map(map)}; }
const ps = book(([p,s]) => ({p:String(p),s}));
const strings = book(r => r.map(String));
const ku = data => ({code:'200000',data});
const kr = orderBook => ({result:'success',orderBook});
const tick = {status:'ok',tick:plain};
const hl = book(([px,sz]) => ({px:String(px),sz:String(sz),n:1}));
const hlWire = {
  allPerpMetas:[{universe:[{name:'BTC',szDecimals:5}]}], perpDexs:[null],
  spotMeta:{universe:[{index:8,name:'@8',tokens:[3,0]}], tokens:[{index:0,name:'USDC'},{index:3,name:'UBTC'}]},
  l2Book:{levels:[hl.bids,hl.asks]}
};
// [path suffix, query/body subset, envelope]
const cases = [
  ['gateio','spot',[['/spot/order_book',{currency_pair:'BTC_USDT',limit:3}, strings]]],
  ['gateio','perp',[['/futures/usdt/order_book',{contract:'BTC_USDT',limit:3},ps],['/contracts/BTC_USDT',{}, {quanto_multiplier:'0.01'}]],true],
  ['kucoin','spot',[['/orderbook/level2_100',{symbol:'BTC-USDT'},ku(strings)]]],
  ['kucoin','perp',[['/level2/depth100',{symbol:'XBTUSDTM'},ku(plain)],['/contracts/XBTUSDTM',{},ku({multiplier:0.01})]],true],
  ['coinbase','spot',[['/market/product_book',{product_id:'BTC-USD',limit:3},{pricebook:book(([p,s])=>({price:String(p),size:String(s)}))}]]],
  ['coinbase','perp',[['/api/v2',{method:'public/get_order_book',instrument_name:'BTC_USDC-PERPETUAL',depth:3},{jsonrpc:'2.0',result:plain}]]],
  ['kraken','spot',[['/public/Depth',{pair:'XBTUSD',count:3},{error:[],result:{XXBTZUSD:book(([p,s])=>[String(p),String(s),1])}}]]],
  ['kraken','perp',[['/v3/orderbook',{symbol:'PF_XBTUSD'},kr(plain)],['/v3/instruments',{}, {result:'success',instruments:[{symbol:'PI_XBTUSD',contractSize:1},{symbol:'PF_XBTUSD',contractSize:0.01}]}]],true],
  ['htx','spot',[['/market/depth',{symbol:'btcusdt',type:'step0'},tick]]],
  ['htx','perp',[['/linear-swap-ex/market/depth',{contract_code:'BTC-USDT',type:'step0'},tick],['/swap_contract_info',{contract_code:'BTC-USDT'},{status:'ok',data:[{contract_code:'BTC-USDT',contract_size:0.01}]}]],true],
  ...['spot','perp'].map(market => ['hyperliquid',market,Object.entries(hlWire).map(([type,response]) =>
    ['/info',{type,...(type === 'l2Book' ? {coin:market === 'spot' ? '@8' : 'BTC'} : {})},response])])
];
for (const [exchange,market,routes,scaled] of cases) {
  test(exchange + ' ' + market + ' wire contract', async () => {
    const seen = new Set();
    const read = createBookReader({adapter:async config => {
      const url = new URL(config.url,config.baseURL);
      const data = config.data ? JSON.parse(config.data) : {};
      const params = {...Object.fromEntries(url.searchParams), ...config.params, ...data, ...data.params};
      const route = routes.find(([path,expected]) => url.pathname.endsWith(path) && Object.entries(expected).every(([k,v])=>String(params[k])===String(v)));
      assert.ok(route, url.pathname + ' ' + JSON.stringify(params));
      seen.add(route);
      return {config,status:200,statusText:'OK',headers:{},data:JSON.stringify(route[2])};
    }});
    const options = {exchange,market,depth:3};
    const wire = await read(normalize(options));
    assert.equal(seen.size,routes.length);
    const curve = buildDepthCurve(wire,options);
    assert.deepEqual(curve.bids.map(p=>p.price), ['99.9','99.75','97']);
    assert.deepEqual(curve.asks.map(p=>p.price), ['100.1','100.25','103']);
    assert.equal(curve.bids[1].cumulativeSize, scaled ? '0.06' : '6');
    assert.equal(curve.bids[1].cumulativeNotional, scaled ? '5.988' : '598.8');
    assert.equal(curve.asks[1].cumulativeNotional, scaled ? '6.012' : '601.2');
    const clipped = buildDepthCurve(wire,{...options,rangeBps:'10'});
    assert.deepEqual(clipped.bids,curve.bids.slice(0,1));
    assert.deepEqual(clipped.asks,curve.asks.slice(0,1));
    for (const band of clipped.bands) {
      assert.equal(band.bidSize,curve.bids[1].cumulativeSize);
      assert.equal(band.askNotional,curve.asks[1].cumulativeNotional);
    }
  });
}
test('lossless wire decimal tokens enter decimal math', () => {
  const book = parseWire('{"bids":[[99.999999999999999999,9007199254740993]],"asks":[]}');
  assert.equal(buildDepthCurve(book).bids[0].notional, '900719925474099299.990992800745259007');
});
