import { Decimal } from 'decimal.js';

export const D = Decimal.clone({ precision: 80 });
export const exchanges = ['gateio', 'kucoin', 'coinbase', 'kraken', 'htx', 'hyperliquid'] as const;
export type Exchange = typeof exchanges[number];
export type Market = 'spot' | 'perp';
export interface ChartOptions {
  exchange?: Exchange;
  market?: Market;
  symbol?: string;
  depth?: number;
  rangeBps?: string | number;
  fixture?: boolean;
}
export interface LevelBook {
  bids: readonly (readonly [string | number, string | number])[];
  asks: readonly (readonly [string | number, string | number])[];
  multiplier?: string | number;
}
export class InputError extends Error {}
export function choice<T extends string>(value: unknown, values: readonly T[], name: string): T {
  if (!values.includes(value as T)) throw new InputError(`${name} must be one of ${values.join(', ')}`);
  return value as T;
}
export function normalize(options: ChartOptions = {}) {
  const exchange = choice(options.exchange ?? 'gateio', exchanges, 'exchange');
  const market = choice(options.market ?? 'spot', ['spot','perp'] as const, 'market');
  const defaults = { gateio:'BTC/USDT', kucoin:'BTC/USDT', coinbase:market === 'perp' ? 'BTC/USDC' : 'BTC/USD', kraken:'BTC/USD', htx:'BTC/USDT', hyperliquid:market === 'perp' ? 'BTC/USDC' : 'UBTC/USDC' };
  if (options.fixture !== undefined && typeof options.fixture !== 'boolean') throw new InputError('fixture must be boolean');
  if (options.symbol !== undefined && typeof options.symbol !== 'string') throw new InputError('symbol must be BASE/QUOTE');
  const symbol = (options.symbol ?? defaults[exchange]).toUpperCase();
  if (!/^[A-Z0-9.]{1,24}\/[A-Z0-9.]{1,24}$/.test(symbol)) throw new InputError('symbol must be BASE/QUOTE');
  const depth = options.depth ?? 25;
  if (!Number.isInteger(depth) || depth < 1 || depth > 100) throw new InputError('depth must be an integer from 1 to 100');
  const range = options.rangeBps;
  if (range != null && (!/^\d+(?:\.\d+)?$/.test(String(range)) || !new D(range).gt(0))) throw new InputError('rangeBps must be a positive decimal');
  return { exchange, market, symbol, depth, rangeBps: range == null ? null : new D(range).toString(), fixture: options.fixture ?? false };
}
export type Request = ReturnType<typeof normalize>;
export interface DepthPoint {
  price: string;
  size: string;
  notional: string;
  cumulativeSize: string;
  cumulativeNotional: string;
  distanceBps: string | null;
}
function positive(value: Decimal.Value) {
  const n = new D(value);
  if (!n.isFinite() || !n.gt(0)) throw new Error('Expected a positive finite book value');
  return n;
}
export function buildDepthCurve(book: LevelBook, options: ChartOptions = {}) {
  const request = normalize(options);
  const multiplier = positive(book.multiplier ?? '1');
  function levels(rows: LevelBook['bids'], direction: number) {
    const grouped = new Map<string, Decimal>();
    for (const [price, size] of rows) {
      const key = positive(price).toString();
      const quantity = new D(size);
      if (quantity.isZero()) continue;
      grouped.set(key, (grouped.get(key) ?? new D(0)).plus(positive(quantity).times(multiplier)));
    }
    return [...grouped].map(([price, size]) => ({price:new D(price), size}))
      .sort((a,b) => direction * a.price.cmp(b.price)).slice(0, request.depth);
  }
  const buy = levels(book.bids, -1), sell = levels(book.asks, 1);
  const bestBid = buy[0]?.price, bestAsk = sell[0]?.price;
  const mid = bestBid && bestAsk ? bestBid.plus(bestAsk).div(2) : null;
  const spread = bestBid && bestAsk ? bestAsk.minus(bestBid) : null;
  const bps = (delta: Decimal) => mid ? delta.times(10000).div(mid).toString() : null;
  function accumulate(side: typeof buy): DepthPoint[] {
    let total = new D(0), quote = new D(0);
    return side.map(({price,size}) => {
      const notional = price.times(size);
      total = total.plus(size);
      quote = quote.plus(notional);
      return { price:price.toString(), size:size.toString(), cumulativeSize:total.toString(), notional:notional.toString(), cumulativeNotional:quote.toString(), distanceBps:mid ? bps(price.minus(mid)) : null };
    });
  }
  const allBids = accumulate(buy), allAsks = accumulate(sell);
  const within = (p: DepthPoint, limit: string | number) => p.distanceBps !== null && new D(p.distanceBps).abs().lte(limit);
  const bands = [25,50,100,200].map(bps => {
    const bid = allBids.findLast(p => within(p,bps)), ask = allAsks.findLast(p => within(p,bps));
    return {bps, bidSize:bid?.cumulativeSize ?? '0', askSize:ask?.cumulativeSize ?? '0', bidNotional:bid?.cumulativeNotional ?? '0', askNotional:ask?.cumulativeNotional ?? '0'};
  });
  const visible = (p: DepthPoint) => !request.rangeBps || !mid || within(p, request.rangeBps);
  const bids = allBids.filter(visible), asks = allAsks.filter(visible);
  const maximum = (key: 'cumulativeSize' | 'cumulativeNotional') => D.max(bids.at(-1)?.[key] ?? 0, asks.at(-1)?.[key] ?? 0).toString();
  return { ...request, bestBid:bestBid?.toString() ?? null, bestAsk:bestAsk?.toString() ?? null,
    midPrice:mid?.toString() ?? null, spread:spread?.toString() ?? null, spreadBps:spread ? bps(spread) : null,
    bids, asks, maxCumulativeSize:maximum('cumulativeSize'), maxCumulativeNotional:maximum('cumulativeNotional'), bands };
}
export type DepthCurve = ReturnType<typeof buildDepthCurve>;

export function fixtureBook(): LevelBook {
  function side(direction: number): [string,string][] {
    return Array.from({length:100}, (_, i) => {
      const offset = new D(i).times('0.12').plus('0.05');
      const price = new D(100).plus(offset.times(direction));
      const size = new D(i).times(direction < 0 ? 7 : 11).mod(17).plus(3).div(10);
      return [price.toString(), size.toString()];
    });
  }
  return {bids:side(-1), asks:side(1)};
}
