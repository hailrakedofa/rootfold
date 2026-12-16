import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import axe from 'axe-core';

const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM || undefined});
let total = 0;
let issues = 0;
const inspect = async (p,label)=>{
  const result = await p.evaluate(async ()=>{
    const { violations } = await window.axe.run(document,{runOnly:{
      type:'tag', values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']
    }});
    return violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target).slice(0,4),
      message:v.nodes[0].failureSummary}));
  });
  total++;
  issues += result.length;
  if (result.length) console.error(label,JSON.stringify(result));
};
try {
  for (const width of [1440,390]) {
    const page = await browser.newPage({viewport:{width,height:900},offline:true,reducedMotion:'reduce'});
    await page.goto(pathToFileURL(resolve('Rootfold.html')).href);
    await page.locator('.file').first().waitFor();
    await page.evaluate(axe.source);
    await inspect(page,width+' create');
    await page.click('#guide');
    await inspect(page,width+' guide');
    await page.keyboard.press('Escape');
    await page.click('#demo');
    await page.locator('.changed').waitFor();
    await inspect(page,width+' mismatch');
    await page.click('#differences');
    await inspect(page,width+' differences only');
    await page.fill('#find','not-here');
    await inspect(page,width+' no results');
    await page.click('#clear-filters');
    await page.fill('#find','light');
    await inspect(page,width+' name search');
    await page.click('#inspect');
    await inspect(page,width+' proof details');
    await page.keyboard.press('Escape');
    await page.click('#demo');
    await page.locator('#result.ok').waitFor();
    await inspect(page,width+' restored');
    await page.click('#choose');
    await inspect(page,width+' new verification');
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(total+' axe-core screens, '+issues+' WCAG rule violations detected.');
if (issues) process.exitCode = 1;
