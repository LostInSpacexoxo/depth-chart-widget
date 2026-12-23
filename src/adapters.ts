import { RestClient as Gate } from 'gateio-api';
import { SpotClient as KuSpot, FuturesClient as KuPerp } from 'kucoin-api';
import { CBAdvancedTradeClient, CBAdvancedTradeGlobalClient } from 'coinbase-api';
import { SpotClient as KrakenSpot, DerivativesClient as KrakenPerp } from '@siebly/kraken-api';
import { SpotClient as HtxSpot, FuturesClient as HtxPerp } from '@siebly/htx-api';
import { RestClient as Hyperliquid } from '@siebly/hyperliquid-api';
import { InputError, type LevelBook, type Request } from './curve.js';

type Rows<T> = { bids: T[]; asks: T[] };
function mapSides<T>(book: Rows<T>, level: (row: T) => [string | number, string | number]): LevelBook {
  return { bids: book.bids.map(level), asks: book.asks.map(level) };
}
function scaled(book: LevelBook, multiplier: string | number | undefined) {
  if (multiplier == null) throw new Error('Missing contract multiplier');
  return { ...book, multiplier };
}

// Node 22 supplies the original token to the JSON reviver. Preserve decimal
// literals and large integers while leaving safe metadata indices as numbers.
export function parseWire(body: string) {
  return JSON.parse(body, (_key: string, value: unknown, context?: {source?: string}) => {
    if (typeof value === 'number' && context?.source &&
        (!Number.isSafeInteger(value) || /[.eE]/.test(context.source))) return context.source;
    return value;
  });
}
export function createBookReader(network: ConstructorParameters<typeof Gate>[1] = {}) {
  const options = { timeout: 10000, transformResponse: [parseWire], ...network };
  const gate = new Gate({}, options);
  const kuSpot = new KuSpot({}, options), kuPerp = new KuPerp({}, options);
  const cbSpot = new CBAdvancedTradeClient({}, options), cbPerp = new CBAdvancedTradeGlobalClient({}, options);
  const krSpot = new KrakenSpot({}, options), krPerp = new KrakenPerp({}, options);
  const htxSpot = new HtxSpot({}, options), htxPerp = new HtxPerp({}, options);
  const hl = new Hyperliquid({}, options);

  return async function readBook({exchange, symbol, market, depth}: Request): Promise<LevelBook> {
    const [base, quote] = symbol.split('/');
    const spot = market === 'spot';
    const pair = symbol.replace('/', '-');
    const xbt = base === 'BTC' ? 'XBT' : base;
    switch (exchange) {
      case 'gateio': {
        const contract = symbol.replace('/', '_');
        if (spot) return gate.getSpotOrderBook({currency_pair:contract, limit:depth});
        if (quote !== 'USDT') throw new InputError('Gate linear perpetuals require a USDT quote');
        const params = {settle:'usdt', contract} as const;
        const [book, info] = await Promise.all([gate.getFuturesOrderBook({...params, limit:depth}), gate.getFuturesContract(params)]);
        return scaled(mapSides(book, row => [row.p, row.s]), info.quanto_multiplier);
      }
      case 'kucoin': {
        if (spot) return (await kuSpot.getOrderBookLevel100({symbol:pair})).data;
        if (!['USDT','USDC'].includes(quote)) throw new InputError('KuCoin linear perpetuals require a USDT or USDC quote');
        const params = {symbol:xbt + quote + 'M'};
        const [book, info] = await Promise.all([kuPerp.getPartOrderBookLevel2Depth100(params), kuPerp.getSymbol(params)]);
        return scaled(book.data, info.data.multiplier);
      }
      case 'coinbase': {
        if (spot) {
          const {pricebook} = await cbSpot.getPublicProductBook({product_id:pair, limit:depth});
          return mapSides(pricebook, row => [row.price, row.size]);
        }
        if (quote !== 'USDC') throw new InputError('Coinbase linear perpetuals require a USDC quote');
        // Global Derivatives returns [price, amount]. Linear amounts are already base units.
        const bookDepth = [1, 5, 10, 20, 50, 100].find(limit => limit >= depth)!;
        const book = await cbPerp.getOrderBook({instrument_name:base + '_USDC-PERPETUAL', depth:bookDepth});
        return mapSides(book, row => [row[0], row[1]]);
      }
      case 'kraken': {
        if (spot) {
          const {result} = await krSpot.getOrderBook({pair:xbt + quote, count:depth});
          const [book] = Object.values(result);
          if (!book) throw new Error('Missing Kraken book');
          return mapSides(book, row => [row[0], row[1]]);
        }
        const instrument = 'PF_' + xbt + quote;
        const [book, info] = await Promise.all([krPerp.getOrderbook({symbol:instrument}), krPerp.getInstruments()]);
        return scaled(book.orderBook, info.instruments.find(i => i.symbol.toUpperCase() === instrument)?.contractSize);
      }
      case 'htx': {
        if (spot) return (await htxSpot.getMarketDepth({symbol:(base + quote).toLowerCase(), type:'step0'})).tick;
        const params = {contract_code:pair};
        const [book, info] = await Promise.all([htxPerp.getLinearSwapMarketDepth({...params, type:'step0'}), htxPerp.getLinearSwapContractInfo(params)]);
        return scaled(book.tick, info.data.find(i => i.contract_code === pair)?.contract_size);
      }
      case 'hyperliquid': {
        if (!spot && quote !== 'USDC') throw new InputError('Hyperliquid main perpetuals require a USDC quote');
        const {levels} = await hl.getOrderBook({coin:spot ? symbol : base});
        return mapSides({bids:levels[0], asks:levels[1]}, row => [row.px, row.sz]);
      }
    }
  };
}
export const readBook = createBookReader();
