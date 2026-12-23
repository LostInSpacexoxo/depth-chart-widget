import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { Window } from 'happy-dom';
const cli = ['--import','./test/offline.mjs','dist/cli.js'];
const run = (...args) => promisify(execFile)(process.execPath,[...cli,...args]);
const expected = file => readFile(new URL('./expected/snapshot.'+file,import.meta.url),'utf8');

test('fixture stdout and --out are byte-exact',async t=>{
  const dir = await mkdtemp(join(tmpdir(),'depth-outputs-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  for (const [extension,options] of [['txt',[]],['json',['--depth','2','--format','json']],['svg',['--depth','2','--format','svg','--theme','light','--metric','notional']]]) {
    const args = ['snapshot','--fixture',...options];
    const {stdout,stderr} = await run(...args);
    assert.equal(stderr,''); assert.equal(stdout,await expected(extension));
    const file = join(dir,'depth.'+extension);
    assert.equal((await run(...args,'--out',file)).stdout,'');
    assert.equal(await readFile(file,'utf8'),stdout);
  }
  const readme = await readFile(new URL('../README.md',import.meta.url),'utf8');
  assert.ok(readme.includes('\n'+await expected('txt')+'\x60\x60\x60'));
});
test('rejects invalid arguments before any fetch',async()=>{
  for (const args of [
    ['snapshot','--depth','0'],['snapshot','--depth','101'],['snapshot','--depth','1.5'],
    ['snapshot','--market','future'],['snapshot','--exchange','other'],['snapshot','--range-bps','NaN'],
    ['snapshot','--metric','volume'],['snapshot','--format','text'],['snapshot','--theme','red'],
    ['snapshot','BTC'],['snapshot','a','b'],['serve','--port','65536'],['serve','--unknown'],
    ['export-embed'],['unknown']
  ]) await assert.rejects(run(...args),err=>err.code===1 && !!err.stderr.trim() && !err.stderr.includes('Offline test blocked'));
});
test('exported assets run with the configured endpoint',async t=>{
  const dir = await mkdtemp(join(tmpdir(),'depth-static-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await run('export-embed','--out-dir',dir,'--endpoint','http://localhost:9000/public/book');
  assert.deepEqual((await readdir(dir)).sort(),['demo.html','depth-chart.js','embed.html']);
  const w = new Window({url:'http://localhost:8080',settings:{enableJavaScriptEvaluation:true}});
  t.after(()=>w.happyDOM.abort());
  let url;
  w.fetch = async value => {url = value; return {ok:false,status:404};};
  w.eval(await readFile(join(dir,'depth-chart.js'),'utf8'));
  const widget = w.document.createElement('depth-chart-widget');
  widget.setAttribute('refresh','0'); w.document.body.append(widget);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(url.origin+url.pathname,'http://localhost:9000/public/book');
  widget.remove();
});
for (const signal of ['SIGINT','SIGTERM']) {
  test('fixture server serves API and assets and closes on '+signal,{timeout:10000},async t=>{
    const child = spawn(process.execPath,[...cli,'serve','--port','0','--fixture','--cors','http://localhost:8080'],{stdio:['ignore','pipe','pipe']});
    t.after(()=>{if(child.exitCode === null && !child.signalCode) child.kill('SIGKILL');});
    const exited = once(child,'exit');
    const start = await Promise.race([once(child.stdout,'data').then(([data])=>String(data)), exited.then(()=>{throw new Error('Server exited at startup');})]);
    const origin = start.trim().split(' ').at(-1);
    const get = path=>fetch(origin+path);
    for (const [path,pattern] of [['/',/Order book depth/],['/embed.html',/URLSearchParams/],['/depth-chart.js',/customElements.define/]]) {
      const response = await get(path);
      assert.equal(response.status,200); assert.match(await response.text(),pattern);
      assert.equal(response.headers.get('access-control-allow-origin'),'http://localhost:8080');
    }
    const response = await get('/api/depth?exchange=kraken&symbol=ETH%2FUSD&market=perp&rangeBps=50&depth=2&fixture=false');
    const curve = await response.json();
    assert.equal(curve.exchange,'kraken'); assert.equal(curve.market,'perp'); assert.equal(curve.symbol,'ETH/USD');
    assert.equal(curve.bids.length,2); assert.equal(curve.rangeBps,'50'); assert.equal(curve.fixture,true);
    for (const [path,status] of [['/api/depth?depth=0',400],['/api/depth?fixture=sometimes',400],['/api/depth?rangeBps=-1',400],['/missing',404]]) {
      const response = await get(path);
      assert.equal(response.status,status); assert.ok((await response.json()).error.message);
    }
    assert.equal((await fetch(origin+'/api/depth',{method:'POST'})).status,405);
    child.kill(signal);
    assert.deepEqual(await exited,[0,null]);
    await assert.rejects(get('/'));
  });
}
