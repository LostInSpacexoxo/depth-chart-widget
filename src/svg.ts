import { D, choice, type DepthCurve } from './curve.js';

export interface RenderOptions { theme?: 'dark' | 'light'; metric?: 'size' | 'notional' }
const palettes = {
  dark: {bg:'#101b22', text:'#eef5f0', muted:'#a7bab9', grid:'#2c3c42', bid:'#52dfae', ask:'#ff777d'},
  light:{bg:'#ffffff', text:'#142a33', muted:'#536a72', grid:'#d8e2e4', bid:'#007853', ask:'#c1394b'}
};
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'}[c]!));
const compact = (value: string) => new D(value).toSignificantDigits(8).toString();
export const plot = {left:72, right:736, top:98, bottom:270, width:800, height:322};

export function chartLayout(curve: DepthCurve, metric: 'size' | 'notional') {
  const values = [...curve.bids, ...curve.asks].map(p => p.price);
  if (curve.midPrice) values.push(curve.midPrice);
  let min = D.min(...(values.length ? values : ['0']));
  let max = D.max(...(values.length ? values : ['1']));
  if (curve.rangeBps && curve.midPrice) {
    const radius = new D(curve.midPrice).times(curve.rangeBps).div(10000);
    min = new D(curve.midPrice).minus(radius);
    max = new D(curve.midPrice).plus(radius);
  } else if (min.eq(max)) {
    const pad = min.abs().times('0.001');
    min = min.minus(pad);
    max = max.plus(pad);
  }
  const ceiling = new D(metric === 'size' ? curve.maxCumulativeSize : curve.maxCumulativeNotional);
  const x = (price: string) => new D(price).minus(min).div(max.minus(min)).times(plot.right-plot.left).plus(plot.left).toFixed(2);
  const y = (value: string) => ceiling.isZero() ? String(plot.bottom) : new D(plot.bottom).minus(new D(value).div(ceiling).times(plot.bottom-plot.top)).toFixed(2);
  return {min, max, ceiling, x, y};
}

export function renderDepthSvg(curve: DepthCurve, options: RenderOptions = {}): string {
  const metric = choice(options.metric ?? 'size', ['size','notional'] as const, 'metric');
  const theme = choice(options.theme ?? 'dark', ['dark','light'] as const, 'theme');
  const c = palettes[theme], {min, max, ceiling, x, y} = chartLayout(curve, metric);
  const {left,right,top,bottom} = plot;
  const [base,quote] = curve.symbol.split('/').map(escape);
  const title = escape(curve.symbol) + ' · ' + escape(curve.market.toUpperCase());
  const line = (x1:number|string,y1:number|string,x2:number|string,y2:number|string,style='') =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c.grid}" ${style}/>`;
  const label = (x:number|string,y:number|string,content:string,attrs='') => `<text x="${x}" y="${y}" ${attrs}>${content}</text>`;
  const grid = [0,1,2,3,4].map(i => {
    const h = top + (bottom-top)*i/4, v = left + (right-left)*i/4;
    const price = min.plus(max.minus(min).times(i).div(4));
    return line(left,h,right,h) + label(left-9,h+4,compact(ceiling.times(4-i).div(4).toString()),'text-anchor="end"')
      + line(v,top,v,bottom,'stroke-dasharray="2 5"') + label(v,bottom+20,compact(price.toString()),'text-anchor="middle"');
  }).join('');
  const paths = (side: 'bids'|'asks', color: string) => {
    const rows = curve[side];
    if (!rows.length) return '';
    const start = x(curve.midPrice ?? rows[0].price);
    let steps = `M${start} ${bottom}`;
    for (const p of rows) steps += ` H${x(p.price)} V${y(metric === 'size' ? p.cumulativeSize : p.cumulativeNotional)}`;
    steps += ` H${side === 'bids' ? left : right}`;
    return `<g data-side="${side}"><path d="${steps} V${bottom} Z" fill="${color}" fill-opacity=".17"/><path d="${steps}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/></g>`;
  };
  const middle = curve.midPrice ? `<line data-mid="" x1="${x(curve.midPrice)}" x2="${x(curve.midPrice)}" y1="${top}" y2="${bottom}" stroke="${c.muted}" stroke-dasharray="4 4"/>` : '';
  const spread = curve.spread === null ? '—' : compact(curve.spread) + '  /  ' + compact(curve.spreadBps!) + ' bps';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 322" role="img" aria-label="${title} depth chart" data-theme="${theme}" data-metric="${metric}" font-family="system-ui, sans-serif">
<title>${title} cumulative depth</title><rect width="800" height="322" rx="8" fill="${c.bg}"/>
<g fill="${c.text}">${label(22,34,title,'font-size="23" font-weight="650"')}${label(778,30,'Mid  '+(curve.midPrice ? compact(curve.midPrice) : '—'),'text-anchor="end" font-size="16"')}</g>
<g fill="${c.muted}" font-size="13">${label(22,56,escape(curve.exchange.toUpperCase())+'  /  ORDER BOOK')}${label(778,53,'Spread  '+spread,'text-anchor="end"')}${label(left,85,'Cumulative '+(metric === 'size' ? base : quote))}${label(right-55,85,'Bids',`fill="${c.bid}" text-anchor="end"`)}${label(right,85,'Asks',`fill="${c.ask}" text-anchor="end"`)}
${grid}${label(400,313,'Price ('+quote+')','text-anchor="middle"')}</g>
${paths('bids',c.bid)}${paths('asks',c.ask)}${middle}
${!curve.bids.length && !curve.asks.length ? label(400,190,'No levels in view',`fill="${c.muted}" text-anchor="middle"`) : ''}</svg>`;
}
