import { build, transform } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const bundle = await build({
  entryPoints:['src/app.js'], bundle:true, write:false, format:'iife', platform:'browser',
  charset:'utf8', target:'es2022', minify:true, legalComments:'none', metafile:true
});
const script = bundle.outputFiles[0].text;
const style = (await transform(await readFile('src/ui.css','utf8'), {
  loader:'css', minify:true, charset:'utf8', target:'es2022'
})).code;
const hash = createHash('sha256').update(script).digest('base64');
const notice = await readFile('THIRD_PARTY_NOTICES.txt','utf8');
assert.ok(!script.toLowerCase().includes('</script'));
assert.ok(!notice.includes('-->'));
assert.ok(Object.keys(bundle.metafile.inputs).every(p => p.startsWith('src/') || p.startsWith('node_modules/@noble/hashes/')));
const html = (await readFile('src/shell.html','utf8'))
  .replace('__CSP__',()=>hash)
  .replace('__STYLE__',()=>style)
  .replace('__SCRIPT__',()=>script)
  .replace('</html>',()=> '<!--\n' + notice.trim() + '\n-->\n</html>');
await writeFile('Rootfold.html',html);
console.log('Rootfold.html:',Buffer.byteLength(html),'bytes',createHash('sha256').update(html).digest('hex'));
