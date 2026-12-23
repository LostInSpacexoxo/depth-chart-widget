import { buildDepthCurve, choice, fixtureBook, normalize } from '../src/curve.ts';
import { chartLayout, plot, renderDepthSvg } from '../src/svg.ts';

const scriptUrl = document.currentScript?.src || location.href;
const defaultEndpoint = '/api/depth';
const attributes = ['exchange','symbol','market','depth','range-bps','metric','refresh','theme','endpoint','mode'];
const ranges = [['50','±0.5%'],['100','±1%'],['200','±2%'],['500','±5%'],['','All']];
const style = `
:host{display:block;color-scheme:dark;--panel:#101b22;--ink:#eef5f0;--muted:#a7bab9;--line:#314149;--accent:#52dfae;font:14px/1.45 system-ui,sans-serif}
:host([theme=light]){color-scheme:light;--panel:#fff;--ink:#142a33;--muted:#536a72;--line:#d2dedc;--accent:#007853}
section{background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:12px;overflow:hidden}
header,footer,.group{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
header,footer{padding:10px 16px;justify-content:space-between}header{border-bottom:1px solid var(--line)}
footer{border-top:1px solid var(--line);color:var(--muted);font:12px ui-monospace,monospace;min-height:20px}
button{color:var(--muted);background:transparent;border:1px solid transparent;border-radius:4px;padding:5px 8px;cursor:pointer;font:inherit;font-size:12px}
button[aria-pressed=true]{color:var(--ink);border-color:var(--line);background:color-mix(in srgb,var(--ink) 8%,transparent)}
button:hover,button:focus-visible{color:var(--accent);outline:1px solid var(--accent)}
svg{display:block;width:100%;height:auto}.plot{position:relative;min-height:90px}
output{position:absolute;pointer-events:none;top:26%;max-width:85%;padding:7px 10px;background:var(--panel);border:1px solid var(--line);border-radius:5px;color:var(--ink);font:12px/1.5 ui-monospace,monospace;white-space:pre-line;overflow-wrap:anywhere}
.status::before{content:'';display:inline-block;width:7px;height:7px;background:var(--accent);border-radius:50%;margin-right:7px}
.status[data-state=Error]::before{background:#ff777d}
@media(max-width:480px){header,footer{padding:6px 9px}button{padding:5px}.group{gap:2px}}
`;
function endpointUrl(value) {
  const url = new URL(value ?? defaultEndpoint, scriptUrl);
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password) throw new Error('Use a public HTTP(S) endpoint');
  return url;
}

class DepthChartWidget extends HTMLElement {
  static observedAttributes = attributes;
  constructor() {
    super();
    const root = this.attachShadow({mode:'open'});
    root.innerHTML = `<style>${style}</style><section aria-label="Order book depth">
      <header><div class="group" role="group" aria-label="Price range">${ranges.map(([v,label])=>`<button data-range="${v}">${label}</button>`).join('')}</div>
      <div class="group" role="group" aria-label="Depth metric"><button data-metric="size">Base</button><button data-metric="notional">Quote</button></div></header>
      <div class="plot"><div class="chart"></div><output hidden></output></div><footer><span class="status" role="status"></span></footer></section>`;
    this.chart = root.querySelector('.chart');
    this.tip = root.querySelector('output');
    root.addEventListener('click', event => {
      const {range,metric} = event.target.dataset ?? {};
      if (range === '') this.removeAttribute('range-bps');
      else if (range !== undefined) this.setAttribute('range-bps',range);
      if (metric) this.setAttribute('metric',metric);
    });
    this.chart.addEventListener('pointermove', event => this.hover(event));
    this.chart.addEventListener('pointerleave', () => this.hideHover());
  }
  connectedCallback() { this.restart(); }
  disconnectedCallback() { this.stop(); }
  attributeChangedCallback(name, before, after) {
    if (!this.isConnected || before === after) return;
    if ((name === 'theme' || name === 'metric') && this.curve) {
      try { this.draw(); } catch (error) { this.error(error); }
    } else this.restart();
  }
  stop() {
    clearTimeout(this.timer);
    this.controller?.abort();
  }
  restart() {
    this.stop();
    const controller = this.controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) this.load(controller.signal); });
  }
  status(state, detail = '') {
    const status = this.shadowRoot.querySelector('.status');
    status.dataset.state = state;
    status.textContent = detail ? state + ' · ' + detail : state;
  }
  error(error) {
    this.curve = null;
    this.chart.replaceChildren();
    this.hideHover();
    this.status('Error', error.message || 'Could not load depth');
  }
  async load(signal) {
    const attr = name => this.getAttribute(name) ?? undefined;
    let refresh = 0;
    try {
      const ms = attr('refresh') ?? '3000';
      if (!/^\d+$/.test(ms) || Number(ms) > 2147483647) throw new Error('Invalid refresh interval');
      refresh = Number(ms) === 0 ? 0 : Math.max(1000, Number(ms));
      const mode = choice(attr('mode') ?? 'live',['live','fixture'],'mode');
      const options = {exchange:attr('exchange'),market:attr('market'),symbol:attr('symbol'),depth:Number(attr('depth') ?? 25),rangeBps:attr('range-bps'),fixture:mode === 'fixture'};
      const request = normalize(options);
      let curve;
      if (request.fixture) curve = buildDepthCurve(fixtureBook(),options);
      else {
        const url = endpointUrl(attr('endpoint'));
        for (const name of ['exchange','symbol','market','depth','rangeBps']) {
          if (request[name] !== null) url.searchParams.set(name,request[name]);
          else url.searchParams.delete(name);
        }
        if (!this.curve) this.status('Loading');
        const response = await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
        if (!response.ok) throw new Error('Data endpoint returned HTTP ' + response.status);
        curve = await response.json();
      }
      if (signal.aborted) return;
      this.curve = curve;
      this.draw();
    } catch (error) {
      if (!signal.aborted) this.error(error);
    } finally {
      if (refresh && !signal.aborted) this.timer = setTimeout(()=>this.load(signal),refresh);
    }
  }
  draw() {
    const metric = this.getAttribute('metric') ?? 'size', theme = this.getAttribute('theme') ?? 'dark';
    this.hideHover();
    this.chart.innerHTML = renderDepthSvg(this.curve,{metric,theme});
    const layout = chartLayout(this.curve,metric);
    this.points = ['bids','asks'].flatMap(side => this.curve[side].map(point=>({side,point,x:Number(layout.x(point.price)),y:Number(layout.y(metric === 'size' ? point.cumulativeSize : point.cumulativeNotional))})));
    for (const button of this.shadowRoot.querySelectorAll('button')) {
      const active = button.dataset.metric !== undefined ? button.dataset.metric === metric : button.dataset.range === (this.curve.rangeBps ?? '');
      button.setAttribute('aria-pressed',String(active));
    }
    this.status(this.curve.fixture ? 'Fixture' : 'Live');
  }
  hideHover() {
    this.tip.hidden = true;
    this.chart.querySelector('.crosshair')?.remove();
  }
  hover(event) {
    const svg = this.chart.querySelector('svg');
    if (!svg || !this.points.length) return;
    const rect = svg.getBoundingClientRect();
    const x = (event.clientX - rect.left) * plot.width / rect.width;
    const y = (event.clientY - rect.top) * plot.height / rect.height;
    if (x < plot.left || x > plot.right || y < plot.top || y > plot.bottom) return this.hideHover();
    const nearest = this.points.reduce((best,p)=>Math.abs(p.x-x)<Math.abs(best.x-x) ? p : best);
    this.hideHover();
    const {side,point} = nearest;
    const [base,quote] = this.curve.symbol.split('/');
    this.tip.textContent = [side === 'bids' ? 'Bid' : 'Ask', point.price+' '+quote+'  ·  '+(point.distanceBps ?? '—')+' bps',point.cumulativeSize+' '+base+'  /  '+point.cumulativeNotional+' '+quote].join('\n');
    this.tip.style[nearest.x < 400 ? 'right' : 'left'] = '8%';
    this.tip.style[nearest.x < 400 ? 'left' : 'right'] = 'auto';
    this.tip.hidden = false;
    const path = document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('class','crosshair');
    path.setAttribute('d',`M${nearest.x} ${plot.top} V${plot.bottom} M${plot.left} ${nearest.y} H${plot.right}`);
    path.setAttribute('stroke','var(--muted)');
    path.setAttribute('stroke-dasharray','3 3');
    svg.append(path);
  }
}
if (!customElements.get('depth-chart-widget')) customElements.define('depth-chart-widget', DepthChartWidget);
function mount(container) {
  if (container.querySelector('depth-chart-widget')) return;
  const widget = document.createElement('depth-chart-widget');
  for (const key of attributes) if (container.hasAttribute('data-'+key)) widget.setAttribute(key,container.getAttribute('data-'+key));
  container.append(widget);
}
const selector = 'div[data-depth-chart-widget]';
document.querySelectorAll(selector).forEach(mount);
new MutationObserver(records => {
  for (const record of records) for (const node of record.addedNodes) {
    if (node.matches?.(selector)) mount(node);
    node.querySelectorAll?.(selector).forEach(mount);
  }
}).observe(document,{childList:true,subtree:true});
