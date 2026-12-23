import { exchanges, fetchDepthChart } from '../dist/index.js';
for (const exchange of exchanges) {
  for (const market of ['spot','perp']) {
    try {
      const curve = await fetchDepthChart({exchange,market});
      if (!curve.bids.length || !curve.asks.length || !curve.midPrice) throw new Error('Empty or one-sided book');
      console.log(exchange,market,curve.symbol,'mid',curve.midPrice);
    } catch (error) {
      console.error(exchange,market,error instanceof Error ? error.message : 'Public request failed');
      process.exitCode = 1;
    }
  }
}
