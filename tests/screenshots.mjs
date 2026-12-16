import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';

// Both assets use the actual offline demo; the social card reuses its rendered tree.
const browser = await chromium.launch({ executablePath:process.env.CHROMIUM || undefined, headless:true });
try {
  await mkdir('docs',{recursive:true});
  const page = await browser.newPage({ viewport:{ width:1380, height:917 }, offline:true, reducedMotion:'reduce' });
  await page.goto(pathToFileURL(resolve('Rootfold.html')).href);
  await page.locator('#chart .node.on').first().waitFor();
  await page.screenshot({path:'docs/explorer.jpg',quality:94,fullPage:true});
  await page.setViewportSize({width:1280,height:640});
  await page.evaluate(()=>{
    const brand = document.querySelector('.brand');
    const chart = document.querySelector('#chart');
    const selection = document.querySelector('#selection').textContent;
    const short = document.querySelector('#root').textContent;
    const card = document.createElement('article');
    card.className='diagram card';
    card.innerHTML='<div class="strap"></div><div class="caption">OFFLINE FILE INTEGRITY</div>' +
      '<h1>One root.<br>Every file.</h1>' +
      '<p>Verify a single download or a complete<br>delivery. No uploads required.</p>' +
      '<div class="hash"></div><div class="file-label"></div><div class="footer-note">SHA-256 &nbsp; / &nbsp; ETHEREUM KECCAK-256</div>';
    card.querySelector('.strap').append(brand);
    card.querySelector('.hash').textContent=short.slice(0,12)+'⋯'+short.slice(-10);
    card.querySelector('.file-label').textContent=selection+'   /   3 steps';
    card.append(chart);
    document.body.replaceChildren(card);
  });
  await page.addStyleTag({ content:
    '.card{display:block;position:relative;height:640px;border-radius:0;padding:0;color:white}' +
    '.card::before{background-size:24px 24px;mask-image:linear-gradient(95deg,transparent 29%,black)}'+
    '.strap{position:absolute;left:74px;top:60px}.brand{font-size:36px;letter-spacing:-1.6px;gap:13px}'+
    '.brand svg{width:49px;height:49px}.brand rect{fill:#c7ff97}.brand path{stroke:#163d2f}'+
    '.caption,.footer-note,.hash,.file-label{position:absolute;font:16px var(--mono);color:#abcec0;letter-spacing:2px}'+
    '.caption{top:74px;right:76px}.card h1{position:absolute;left:72px;top:166px;font-size:104px;letter-spacing:-5.6px;line-height:.99}'+
    '.card p{position:absolute;left:76px;top:414px;font-size:23px;color:#d7e8df;line-height:1.47;letter-spacing:-.4px}'+
    '.card #chart{position:absolute;right:8px;top:140px;width:750px;height:340px}.card #chart>svg{max-height:none}'+
    '.footer-note,.hash,.file-label{font-size:15px;letter-spacing:1px}.footer-note{bottom:68px;left:77px;color:#a4c7b9}'+
    '.hash{bottom:68px;right:76px;color:#c4ff93}.file-label{bottom:68px;left:600px;white-space:pre}' });
  await page.screenshot({path:'docs/social.png'});
} finally {
  await browser.close();
}
