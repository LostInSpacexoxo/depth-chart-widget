import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve('.');
const work = mkdtempSync(join(tmpdir(),'depth-chart-install-'));
const env = {...process.env, npm_config_offline:'true', npm_config_audit:'false', npm_config_fund:'false', GIT_ALLOW_PROTOCOL:'file'};
function run(command,args,cwd) {
  return execFileSync(command,args,{cwd,env,encoding:'utf8',stdio:['ignore','pipe','inherit']});
}
try {
  const packed = JSON.parse(run('npm',['pack','--json','--pack-destination',work],root))[0];
  const head = run('git',['rev-parse','HEAD'],root).trim();
  const packages = {tarball:join(work,packed.filename),git:'git+'+pathToFileURL(root).href+'#'+head};
  for (const [kind,spec] of Object.entries(packages)) {
    const dir = join(work,kind);
    mkdirSync(dir);
    writeFileSync(join(dir,'package.json'),JSON.stringify({name:'depth-chart-consumer',version:'1.0.0',private:true,type:'module'}));
    run('npm',['install','--offline',spec],dir);
    run(process.execPath,['--input-type=module','-e',`
      import assert from 'node:assert/strict';
      import {readFile} from 'node:fs/promises';
      import {fetchDepthChart,renderDepthSvg} from 'depth-chart-widget';
      const curve = await fetchDepthChart({fixture:true});
      assert.equal(curve.midPrice,'100');
      assert.match(renderDepthSvg(curve),/<svg /);
      for (const file of ['depth-chart.js','embed.html','demo.html']) {
        assert.ok((await readFile(new URL(import.meta.resolve('depth-chart-widget/browser/'+file)))).length);
      }
    `],dir);
    const snapshot = run(join(dir,'node_modules','.bin','depth-chart-widget'),['snapshot','--fixture'],dir);
    if (!snapshot.startsWith('gateio spot · BTC/USDT (fixture)\n')) throw new Error('Unexpected installed CLI output');
    console.log(kind+' installation passed');
  }
} finally {
  rmSync(work,{recursive:true,force:true});
}
