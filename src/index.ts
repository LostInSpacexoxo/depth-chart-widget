import { buildDepthCurve, fixtureBook, normalize, type ChartOptions } from './curve.js';
export { buildDepthCurve, exchanges, type ChartOptions, type DepthCurve, type DepthPoint, type LevelBook, type Exchange, type Market } from './curve.js';
export { renderDepthSvg, type RenderOptions } from './svg.js';

export async function fetchDepthChart(options: ChartOptions = {}) {
  const request = normalize(options);
  const book = request.fixture ? fixtureBook() : await (await import('./adapters.js')).readBook(request);
  return buildDepthCurve(book, options);
}
