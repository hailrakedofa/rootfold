import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { parseDocument, inspect, build, hashFiles } from '../src/merkle.js';

const url = pathToFileURL(resolve('Rootfold.html')).href;
const browser = await chromium.launch({ headless:true, executablePath:process.env.CHROMIUM || undefined });
console.log('Chromium',browser.version());
const context = await browser.newContext({ offline:true, acceptDownloads:true, reducedMotion:'reduce' });
const errors = [];
const requests = [];
let checks = 0;
const equal = (a,b,why) => { assert.deepEqual(a,b,why); checks++; };
const ok = (value,why) => { assert.ok(value,why); checks++; };
const file = (name,data) => ({ name, mimeType:'application/octet-stream', buffer:Buffer.from(data) });
const fixture = [
  file('report.csv','visitors,month\n914,Nov\n'),
  file('quartz.raw',new Uint8Array(43211).fill(62)),
  file('café.txt','E\u0301té · one'),
  file('zero.bin',''),
  file('items.json','[1,2,3]')
];

async function open() {
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{ if(m.type()==='error') errors.push(m.text().slice(0,300)); });
  page.on('request',r=>{ if (!/^(file|blob|data):/.test(new URL(r.url()).protocol)) requests.push(r.url()); });
  await page.goto(url);
  await page.locator('.file').first().waitFor();
  return page;
}

const by = (p,id)=>p.locator('#'+id);
const click = (p,id)=>by(p,id).click();
const txt = (p,id)=>by(p,id).textContent();
const visible = (p,id)=>by(p,id).isVisible();
const done = p=>p.waitForFunction(()=>document.getElementById('busy').hidden);
async function select(p,id,files) {
  await by(p,id).setInputFiles(files);
  await done(p);
}
async function download(p,id) {
  const wait = p.waitForEvent('download');
  await click(p,id);
  const d = await wait;
  const bytes = await readFile(await d.path());
  ok(!await d.failure() && bytes.length>0,'A non-empty download should succeed');
  return file(d.suggestedFilename(),bytes);
}
const payload = f=>JSON.parse(f.buffer.toString());
const checkDisplay = async (p,width,height) => {
  await p.setViewportSize({width,height});
  const result = await p.evaluate(()=>{
    const root = document.documentElement;
    const visible = [...document.querySelectorAll('button,input:not([type=file])')].filter(el=>el.getClientRects().length);
    return {
      overflow: root.scrollWidth>root.clientWidth,
      controls:visible.filter(el=>el.getBoundingClientRect().left< -1 || el.getBoundingClientRect().right > innerWidth+1)
        .map(el=>el.id||el.className),
      labels:visible.filter(el=>!el.labels?.length&&!el.getAttribute('aria-label')&&!el.textContent.trim()).length
    };
  });
  equal(result,{ overflow:false,controls:[],labels:0 },'No clipped or unnamed controls at '+width);
};
const views = [[1440,900],[1120,800],[980,730],[901,730],[900,800],[768,1024],[640,780],[430,850],[390,844],[360,740],[320,620]];
try {
  const p = await open();
  equal(await p.locator('.file').count(),8);
  equal(await txt(p,'selection'),'light-curve.csv');
  equal(await p.locator('#chart .node.sibling').count(),3);
  const originalRoot = await txt(p,'root');
  const sampleFile = await download(p,'sample-file');
  const sampleProof = await download(p,'proof');
  equal(payload(sampleProof).root,originalRoot);
  equal(payload(sampleProof).file.name,sampleFile.name);
  equal(payload(sampleProof).file.sha256,'0x'+createHash('sha256').update(sampleFile.buffer).digest('hex'));
  await p.locator('.file').first().focus();
  await p.keyboard.press('End');
  equal(await p.locator('.file').last().getAttribute('aria-pressed'),'true');
  await p.keyboard.press('ArrowUp');
  equal(await p.locator('.file').nth(6).getAttribute('aria-pressed'),'true');
  await p.locator('#chart [data-rank="1"] .peg').click();
  equal(await p.locator('.file').nth(1).getAttribute('aria-pressed'),'true');
  await click(p,'guide');
  equal(await visible(p,'details'),true);
  await p.keyboard.press('Escape');
  equal(await visible(p,'details'),false);
  for (const [w,h] of views) await checkDisplay(p,w,h);
  await click(p,'demo');
  await done(p);
  equal(await p.locator('.changed').count(),1);
  equal(await txt(p,'verdict'),'1 difference found');
  equal(await txt(p,'root'),originalRoot);
  equal(await txt(p,'selection'),'light-curve.csv');
  const badReport = payload(await download(p,'save-report'));
  equal(badReport.verdict,'different-files');
  const problem = badReport.rows.find(r=>r.status==='changed');
  equal(problem.actual.size,problem.expected.size,'Same-size edit must still be detected');
  await click(p,'inspect');
  equal(await p.locator('.bad-hash').count(),5);
  equal(await txt(p,'alternate'),await p.locator('.bad-hash').last().textContent());
  ok(await p.locator('.bad-hash').last().textContent()!==originalRoot);
  await click(p,'close');
  for (const [w,h] of views) await checkDisplay(p,w,h);
  await click(p,'demo');
  await done(p);
  equal(await txt(p,'verdict'),'Sample restored');
  equal(payload(await download(p,'save-report')).verdict,'verified');
  await click(p,'choose');
  equal(await by(p,'anchor').inputValue(),'');
  equal(await visible(p,'empty'),true);
  await select(p,'document',sampleProof);
  await select(p,'files',sampleFile);
  equal(await txt(p,'verdict'),'Files match the document, not yet verified');
  await by(p,'anchor').fill(originalRoot);
  equal(await txt(p,'verdict'),'Verified against your root');

  await click(p,'create');
  await select(p,'files',fixture.slice(0,3));
  equal(await p.locator('.file').count(),3);
  await select(p,'files',fixture.slice(3));
  equal(await p.locator('.file').count(),5);
  const expected = await hashFiles(fixture.map(f=>new File([f.buffer],f.name)));
  const root = await txt(p,'root');
  equal(root,build(expected).root);
  await select(p,'files',fixture.slice(0,1));
  ok((await txt(p,'problem')).includes('Duplicate name'));
  equal(await txt(p,'root'),root,'Reject duplicate without losing existing set');
  await click(p,'dismiss');
  const fullFile = await download(p,'manifest');
  const full = parseDocument(fullFile.buffer.toString());
  equal(inspect(full,expected,root).verdict,'verified');
  await p.getByRole('button',{name:/quartz\.raw/}).first().click();
  const singleFile = await download(p,'proof');
  equal(payload(singleFile).file.name,fixture[1].name);
  ok(!singleFile.buffer.toString().includes(fixture[0].name));
  await p.getByRole('button',{name:'Remove quartz.raw'}).click();
  equal(await p.locator('.file').count(),4);
  ok(await txt(p,'root')!==root);
  await click(p,'reset');
  equal(await visible(p,'empty'),true);

  const q = await open();
  await click(q,'verify');
  equal(await by(q,'anchor').inputValue(),'');
  await select(q,'document',fullFile);
  equal(await by(q,'anchor').inputValue(),'','Never trust an imported root automatically');
  await select(q,'files',[...fixture].reverse());
  equal(payload(await download(q,'save-report')).verdict,'unanchored');
  await by(q,'anchor').fill('0x1234');
  equal(await by(q,'anchor').getAttribute('aria-invalid'),'true');
  equal(await visible(q,'save-report'),false);
  await by(q,'anchor').fill('0x'+'c'.repeat(64));
  equal(await txt(q,'verdict'),'Different root');
  equal(payload(await download(q,'save-report')).verdict,'different-root');
  await by(q,'anchor').fill(root.substring(2).toUpperCase());
  equal(payload(await download(q,'save-report')).verdict,'verified');
  await select(q,'files',[...fixture.slice(1),file('renamed.csv',fixture[0].buffer)]);
  equal(await q.locator('.missing').count(),1);
  equal(await q.locator('.extra').count(),1);
  ok((await txt(q,'advice')).includes('renamed.csv'));
  await q.locator('.extra .file').click();
  equal(await visible(q,'inspect'),false);
  ok((await txt(q,'chart')).includes('Not in this document'));
  await select(q,'files',[...fixture.slice(1),file('report.csv','corrupted')]);
  equal(await q.locator('.changed').count(),1);
  equal(await txt(q,'selection'),'report.csv');
  await select(q,'document',singleFile);
  equal(await visible(q,'result'),false);
  await select(q,'files',fixture[1]);
  equal(await txt(q,'verdict'),'Verified against your root');
  const forged = payload(singleFile);
  forged.proof[0] = '0x'+'f'.repeat(64);
  await select(q,'document',file('forged.json',JSON.stringify(forged)));
  equal(await visible(q,'result'),false);
  equal(await visible(q,'board'),false);
  ok((await txt(q,'problem')).includes('does not match'));
  await select(q,'document',file('large.json',' '.repeat(1024*1024+1)));
  ok((await txt(q,'problem')).includes('1 MiB'));

  await click(q,'direct');
  await by(q,'anchor').fill('');
  await select(q,'files',fixture);
  equal(await txt(q,'verdict'),'Root computed, not yet verified');
  equal(await txt(q,'root'),root);
  equal(await q.locator('.file').count(),fixture.length);
  await by(q,'anchor').fill(root);
  equal(await txt(q,'verdict'),'Verified against your root');
  equal(payload(await download(q,'save-report')).mode,'root-only');
  await select(q,'files',fixture.slice(1));
  equal(await txt(q,'verdict'),'Different root');
  equal(await txt(q,'root-name'),'LOCAL ROOT');
  await select(q,'document',singleFile);
  equal(await txt(q,'root-name'),'DOCUMENT ROOT');
  await select(q,'files',fixture[1]);
  equal(await txt(q,'verdict'),'Verified against your root');
  await click(q,'create');
  await select(q,'files',file('<img onerror=alert(1)>.txt','hi'));
  equal(await q.locator('#file-list img').count(),0);
  equal(await txt(q,'selection'),'<img onerror=alert(1)>.txt');
  await click(q,'inspect');
  equal(await q.locator('#detail-body img').count(),0);
  await click(q,'close');
  equal(payload(await download(q,'proof')).proof,[]);
  await select(q,'files',Array.from({length:35},(_,i)=>file('d'+i+'.txt','sample'+i)));
  equal(await q.locator('.file').count(),36);
  equal(await q.locator('#chart .node.sibling').count(),payload(await download(q,'proof')).proof.length);
  await click(q,'reset');
  await q.evaluate(()=>{
    const transfer = new DataTransfer();
    transfer.items.add(new File(['morning'],'drag.csv'));
    document.dispatchEvent(new DragEvent('dragenter',{dataTransfer:transfer,cancelable:true,bubbles:true}));
    document.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,cancelable:true,bubbles:true}));
  });
  await done(q);
  equal(await txt(q,'selection'),'drag.csv');
  const retained = await txt(q,'root');
  await q.evaluate(()=>{
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(1024*1024*9)],'cancel.dat'));
    document.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,cancelable:true,bubbles:true}));
    document.getElementById('cancel').click();
  });
  await done(q);
  equal(await txt(q,'root'),retained);
  equal(await q.locator('.file').count(),1);
  await click(q,'reset');
  await q.evaluate(()=>{
    const dt = new DataTransfer();
    for (let i=0;i<1024;i++) dt.items.add(new File(['v'+i],'leaf-'+i+'.txt'));
    document.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,cancelable:true,bubbles:true}));
  });
  await done(q);
  equal(await q.locator('.file').count(),1024);
  equal(await q.locator('#chart .node.sibling').count(),10);
  const batch = await download(q,'manifest');
  equal(parseDocument(batch.buffer.toString()).files.length,1024);
  await select(q,'files',[file('overflow.txt','x')]);
  ok((await txt(q,'problem')).includes('1024'));
  equal(await q.locator('.file').count(),1024);
  equal(await q.evaluate(()=>[localStorage.length, sessionStorage.length]),[0,0]);
  equal(requests,[],'No external page requests');
  equal(errors,[],'No browser errors');
  console.log(checks+' browser assertions passed, including '+(views.length*2)+' responsive screens.');
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
