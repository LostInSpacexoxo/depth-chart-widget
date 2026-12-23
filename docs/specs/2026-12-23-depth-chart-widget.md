# Cumulative order book depth, v0.1.0

## Goal

Publish an ESM library, CLI, local server and standalone embeddable chart for public spot and linear perpetual order books on Gate, KuCoin, Coinbase, Kraken, HTX and Hyperliquid.

## Decisions

- Resolve venue instruments and contract units using public SDK methods. Normalize into base units, sort before limiting depth and calculate with decimal.js. Return decimal strings.
- Use signed distances from the two-sided midpoint. An empty or one-sided book has no midpoint or spread. Liquidity bands summarize the requested book depth before clipping the displayed curve.
- Share deterministic fixtures and SVG rendering between Node and a bundled classic script. The browser only contacts the configured data endpoint in live mode.
- Serve static assets from a fixed route list. Use loopback by default. Allow an HTTP endpoint to be configured when exporting the assets.

## Acceptance criteria

All twelve adapters produce consistent curves. Snapshot exports, package entry points, the HTTP API, both embed methods, zoom, hover and metric selection work. Offline fixtures and README stdout agree byte for byte. Git installation builds the browser assets.

## Test plan

Exercise SDK wire responses, ordering, units, decimal totals, boundaries and empty books. Test CLI formats and failures, loopback HTTP and shutdown, and browser behavior in happy-dom with outbound connections blocked. Run typecheck, build, tests and offline tarball/local Git installation checks. Provide a separate opt-in live script.
