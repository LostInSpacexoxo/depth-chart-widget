import { build } from 'esbuild';
import { copyFile, mkdir, chmod, readFile } from 'node:fs/promises';
await mkdir('dist/browser', {recursive:true});
await build({entryPoints:['browser/widget.js'], bundle:true, format:'iife', target:'es2022', outfile:'dist/browser/depth-chart.js', legalComments:'inline',footer:{js:'/* Bundled decimal.js license\n'+await readFile(new URL('./LICENCE.md',import.meta.resolve('decimal.js')),'utf8')+'*/'}});
for (const name of ['demo.html','embed.html']) await copyFile('browser/'+name,'dist/browser/'+name);
await chmod('dist/cli.js',0o755);
