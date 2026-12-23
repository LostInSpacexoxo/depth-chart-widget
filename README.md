# depth-chart-widget

```sh
npm install github:LostInSpacexoxo/depth-chart-widget
```

Plot cumulative spot and linear perpetual order books from six exchanges with one HTML tag, or export the same chart from Node.js. The server and CLI use public REST endpoints and require Node.js 22 or later. The browser assets run as plain HTML and JavaScript with no external scripts, fonts or telemetry.

## Embed a chart

Start the local data server, then open `http://127.0.0.1:8787/` for the interactive demo. Select an exchange, market and source, then choose **Apply**.

```sh
npx depth-chart-widget serve --host 127.0.0.1 --port 8787
```

On a page served from the same origin:

```html
<script src="/depth-chart.js"></script>
<depth-chart-widget exchange="gateio" symbol="BTC/USDT" market="spot" depth="25" range-bps="100" metric="size" refresh="3000" theme="dark"></depth-chart-widget>
```

For a cross-origin embed, use the absolute URL of the hosted script. By default the widget fetches `/api/depth` on the script's origin. Use `endpoint` to point at another public data server. Set `mode="fixture"` for a deterministic preview that makes no data requests. Zoom and switch between cumulative base size and quote notional, or hover over a level to inspect its price, distance and totals.

An iframe works without adding the custom element to your page:

```html
<iframe title="BTC/USDT depth" width="800" height="420" style="border:0;max-width:100%"
  src="/embed.html?exchange=gateio&amp;symbol=BTC/USDT&amp;market=spot&amp;depth=25&amp;rangeBps=100&amp;theme=dark&amp;refresh=3000"></iframe>
```

The same script also mounts containers with data attributes:

```html
<div data-depth-chart-widget data-exchange="kraken" data-symbol="BTC/USD" data-market="spot"></div>
```

| Attribute | Values and defaults |
| --- | --- |
| `exchange`, `market` | One of the six identifiers below. Defaults to `gateio` and `spot`. Use `perp` for linear perpetuals. |
| `symbol` | `BASE/QUOTE`. Defaults to the example for the selected venue and market. |
| `depth` | Maximum levels per side, 1–100, default 25. A venue may supply fewer. |
| `range-bps` | Positive decimal distance on either side of mid. Omit for all retrieved levels. |
| `metric`, `theme` | `size` (base) or `notional` (quote), and `dark` or `light`. Defaults to size and dark. |
| `refresh` | Milliseconds between completed requests. Default 3000, minimum 1000, or 0 for a single snapshot. |
| `mode`, `endpoint` | `live` (default) or `fixture`. The default live endpoint is `/api/depth`. |

For static hosting, copy the three browser assets with a configured endpoint. The data server must allow the embedding page's origin through CORS. The server's default CORS origin is `*`.

```sh
npx depth-chart-widget export-embed --out-dir public/charts --endpoint https://depth.example.org/api/depth
```

## Take a snapshot

```sh
npx depth-chart-widget snapshot --fixture
```

```text
gateio spot · BTC/USDT (fixture)
Mid 100 | Spread 0.1 (10 bps)
Band      Bid BTC  Ask BTC  Bid USDT  Ask USDT
±25 bps       1.3      1.7   129.815   170.253
±50 bps       3.7      4.4   369.035   441.264
±100 bps      8.4      9.4   835.584   944.862
±200 bps     18.7     18.7  1850.093  1888.683
```

```sh
npx depth-chart-widget snapshot BTC/USD --exchange kraken --market perp --depth 50 --range-bps 100 --format svg --metric notional --theme light --out depth.svg
npx depth-chart-widget snapshot UBTC/USDC --exchange hyperliquid --format json
npx depth-chart-widget serve --fixture --cors 'http://localhost:3000'
```

The fixture server serves deterministic data for every request. Both server modes expose `GET /api/depth` with `exchange`, `symbol`, `market`, `depth`, `rangeBps` and `fixture` query parameters. For example, `/api/depth?exchange=htx&market=perp&rangeBps=100&fixture=true` returns JSON. Errors have an HTTP status and an `error` object containing `code` and `message`. SIGINT or SIGTERM closes the listener.

## ESM library

```js
import { fetchDepthChart, buildDepthCurve, renderDepthSvg } from 'depth-chart-widget';

const curve = await fetchDepthChart({
  exchange: 'kucoin', market: 'perp', symbol: 'BTC/USDT', depth: 40, rangeBps: '200'
});
const svg = renderDepthSvg(curve, { theme: 'dark', metric: 'notional' });

// Build a curve directly from [price, quantity] rows.
const local = buildDepthCurve({
  bids: [['99.9', '3'], ['99.8', '4']],
  asks: [['100.1', '2']],
  multiplier: '0.01' // Base units per contract. Defaults to 1.
}, { symbol: 'BTC/USDT' });
```

Each side starts at its best price and accumulates outward. Duplicate prices combine before the depth limit. Each point includes `price`, base `size`, `notional` (price × size), both cumulative totals and signed `distanceBps` from mid. Financial values are decimal strings, computed with decimal.js at 80 significant digits. Supply decimal strings for exact input to `buildDepthCurve`.

The curve includes best prices, midpoint, spread in price and bps, and maxima across the visible sides. Inclusive 25, 50, 100 and 200 bps bands summarize the requested depth before display clipping. Empty and one-sided books have a null midpoint and spread, null distances and zero band totals. Available levels remain visible in that case.

## Exchanges and SDKs

This package uses the Siebly TypeScript SDKs because they are easy to use. They provide typed request and response models, request signing for authenticated apps, and WebSocket reconnects. This widget uses their keyless public REST methods.

| Exchange identifier | Example spot | Example linear perp | SDK |
| --- | --- | --- | --- |
| `gateio` | BTC/USDT | BTC/USDT | [npm](https://www.npmjs.com/package/gateio-api) · [GitHub](https://github.com/sieblyio/gateio-api) |
| `kucoin` | BTC/USDT | BTC/USDT | [npm](https://www.npmjs.com/package/kucoin-api) · [GitHub](https://github.com/sieblyio/kucoin-api) |
| `coinbase` | BTC/USD | BTC/USDC | [npm](https://www.npmjs.com/package/coinbase-api) · [GitHub](https://github.com/sieblyio/coinbase-api) |
| `kraken` | BTC/USD | BTC/USD | [npm](https://www.npmjs.com/package/@siebly/kraken-api) · [GitHub](https://github.com/sieblyio/kraken-api) |
| `htx` | BTC/USDT | BTC/USDT | [npm](https://www.npmjs.com/package/@siebly/htx-api) · [GitHub](https://github.com/sieblyio/htx-api) |
| `hyperliquid` | UBTC/USDC | BTC/USDC | [npm](https://www.npmjs.com/package/@siebly/hyperliquid-api) · [GitHub](https://github.com/sieblyio/hyperliquid-api) |

Gate USDT futures, KuCoin futures, Kraken PF instruments and HTX linear swaps use instrument metadata to convert contracts to base units. Coinbase Global Derivatives linear book amounts and Hyperliquid sizes are already in base units. Hyperliquid spot accepts native pairs such as `UBTC/USDC`, resolved through the SDK's asset metadata.

## Development

```sh
npm ci
npm run typecheck
npm run build
npm test
npm run verify:package
```

Builds generate ESM, TypeScript declarations and the three standalone assets in `dist/browser/`. Tests block outbound connections and exercise SDK wire responses, local HTTP, the CLI and the Web Component. Package verification installs the tarball and the current Git commit into temporary consumer projects with npm in offline mode. It requires a populated npm cache. To explicitly contact all twelve public markets, run `npm run test:live`.

MIT licensed.
