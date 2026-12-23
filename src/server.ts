import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fetchDepthChart } from './index.js';
import { InputError, choice, exchanges } from './curve.js';

export const assetNames = ['depth-chart.js','embed.html','demo.html'] as const;
export type AssetName = typeof assetNames[number];
export const readAsset = (name: AssetName) => readFile(new URL('./browser/'+name, import.meta.url),'utf8');

export function depthServer({cors = '*', fixture = false} = {}) {
  const routes = new Map<string,AssetName>([['/','demo.html'],...assetNames.map(name=>['/'+name,name] as const)]);
  return createServer(async (req,res) => {
    res.setHeader('Access-Control-Allow-Origin',cors);
    res.setHeader('X-Content-Type-Options','nosniff');
    function json(status: number, data: unknown) {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      res.end(JSON.stringify(data));
    }
    try {
      if (req.method !== 'GET') {
        res.setHeader('Allow','GET');
        return json(405,{error:{code:'method_not_allowed',message:'Use GET'}});
      }
      const url = new URL(req.url ?? '/', 'http://localhost');
      const asset = routes.get(url.pathname);
      if (asset) {
        const contents = await readAsset(asset);
        res.writeHead(200,{'Content-Type':asset.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8'});
        res.end(contents);
        return;
      }
      if (url.pathname !== '/api/depth') return json(404,{error:{code:'not_found',message:'Route not found'}});
      const p = url.searchParams;
      const flag = choice(p.get('fixture') ?? 'false',['true','false','1','0'],'fixture');
      const curve = await fetchDepthChart({
        exchange:choice(p.get('exchange') ?? 'gateio',exchanges,'exchange'),
        market:choice(p.get('market') ?? 'spot',['spot','perp'] as const,'market'),
        symbol:p.get('symbol') ?? undefined,
        depth:p.has('depth') ? Number(p.get('depth')) : undefined,
        rangeBps:p.get('rangeBps') ?? undefined,
        fixture:fixture || flag === 'true' || flag === '1'
      });
      json(200,curve);
    } catch (error) {
      if (error instanceof InputError) json(400,{error:{code:'invalid_request',message:error.message}});
      else json(502,{error:{code:'unavailable',message:'Depth data or chart asset unavailable'}});
    }
  });
}
