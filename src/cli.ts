#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { choice, exchanges, type DepthCurve } from './curve.js';
import { fetchDepthChart, renderDepthSvg } from './index.js';
import { depthServer, assetNames, readAsset } from './server.js';

const help = `depth-chart-widget snapshot [SYMBOL] [--exchange NAME] [--market spot|perp] [--depth N]
  [--range-bps N] [--format table|json|svg] [--metric size|notional] [--theme dark|light] [--out FILE] [--fixture]
depth-chart-widget serve [--host HOST] [--port PORT] [--cors ORIGIN] [--fixture]
depth-chart-widget export-embed --out-dir DIR [--endpoint URL]`;
const string = {type:'string'} as const, flag = {type:'boolean'} as const;

function table(curve: DepthCurve) {
  const [base,quote] = curve.symbol.split('/');
  const rows = [
    ['Band', 'Bid '+base, 'Ask '+base, 'Bid '+quote, 'Ask '+quote],
    ...curve.bands.map(b => ['±'+b.bps+' bps',b.bidSize,b.askSize,b.bidNotional,b.askNotional])
  ];
  const widths = rows[0].map((_,i)=>Math.max(...rows.map(row=>row[i].length)));
  return [curve.exchange+' '+curve.market+' · '+curve.symbol+(curve.fixture ? ' (fixture)' : ''),
    'Mid '+(curve.midPrice ?? '—')+' | Spread '+(curve.spread ?? '—')+' ('+(curve.spreadBps ?? '—')+' bps)',
    ...rows.map(row=>row.map((v,i)=>i === 0 ? v.padEnd(widths[i]) : v.padStart(widths[i])).join('  '))].join('\n');
}
async function run([command,...args]: string[]) {
  if (!command || command === '--help' || command === '-h' || args.includes('--help')) return console.log(help);
  switch (command) {
    case 'snapshot': {
      const {values:v, positionals} = parseArgs({args,allowPositionals:true,options:{
        exchange:string, market:string, depth:string, 'range-bps':string, format:string, metric:string, theme:string, out:string, fixture:flag
      }});
      if (positionals.length > 1) throw new Error('Expected at most one symbol');
      const metric = choice(v.metric ?? 'size',['size','notional'] as const,'metric');
      const theme = choice(v.theme ?? 'dark',['dark','light'] as const,'theme');
      const format = choice(v.format ?? 'table',['table','json','svg'],'format');
      const curve = await fetchDepthChart({symbol:positionals[0],exchange:choice(v.exchange ?? 'gateio',exchanges,'exchange'),
        market:choice(v.market ?? 'spot',['spot','perp'] as const,'market'),depth:v.depth === undefined ? undefined : Number(v.depth),
        rangeBps:v['range-bps'],fixture:v.fixture});
      const body = format === 'json' ? JSON.stringify(curve,null,2) : format === 'svg' ? renderDepthSvg(curve,{metric,theme}) : table(curve);
      if (v.out !== undefined) await writeFile(v.out,body+'\n');
      else process.stdout.write(body+'\n');
      break;
    }
    case 'serve': {
      const {values:v} = parseArgs({args,options:{host:string,port:string,cors:string,fixture:flag}});
      const port = Number(v.port ?? 8787), host = v.host ?? '127.0.0.1';
      if (!/^\d+$/.test(v.port ?? '8787') || !Number.isInteger(port) || port > 65535) throw new Error('port must be 0..65535');
      if (!host.trim()) throw new Error('host must have a value');
      const server = depthServer({cors:v.cors,fixture:v.fixture});
      await new Promise<void>((resolve,reject) => {
        server.once('error',reject);
        server.listen(port,host,resolve);
      });
      const address = server.address();
      console.log('Listening on http://'+(host.includes(':') ? '['+host+']' : host)+':'+(typeof address === 'object' && address ? address.port : port));
      let closing = false;
      const close = () => {
        if (closing) return;
        closing = true;
        const timer = setTimeout(()=>server.closeAllConnections(),3000);
        timer.unref();
        server.close(()=>clearTimeout(timer));
      };
      process.once('SIGINT',close);
      process.once('SIGTERM',close);
      break;
    }
    case 'export-embed': {
      const {values:v} = parseArgs({args,options:{'out-dir':string,endpoint:string}});
      const directory = v['out-dir'];
      if (!directory) throw new Error('--out-dir is required');
      if (v.endpoint !== undefined) {
        const url = new URL(v.endpoint,'http://localhost');
        if (!v.endpoint.trim() || !['http:','https:'].includes(url.protocol) || url.username || url.password) throw new Error('Use a public HTTP(S) endpoint');
      }
      await mkdir(directory,{recursive:true});
      for (const name of assetNames) {
        let contents = await readAsset(name);
        if (v.endpoint && name === 'depth-chart.js') contents = contents.replace('"/api/depth"',()=>JSON.stringify(v.endpoint));
        await writeFile(join(directory,name),contents);
      }
      break;
    }
    default: throw new Error('Unknown command. Use --help for usage.');
  }
}
run(process.argv.slice(2)).catch(error=>{
  console.error(error instanceof Error ? error.message : 'Could not fetch depth');
  process.exitCode = 1;
});
