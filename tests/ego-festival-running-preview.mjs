const task=await createTaskSpace('春节分类运行效果');
const page=task.page('p1');
await page.goto('http://127.0.0.1:8787/game');
await page.waitForFunction(()=>document.querySelector('#tabs button'),undefined,{timeout:30000});
await page.evaluate(()=>{const modal=document.querySelector('#modal');if(modal)modal.style.display='none'});
await page.click('css=#tabs button:text-is("商城")');
await page.waitForFunction(()=>document.querySelector('#hall')?.classList.contains('open'),undefined,{timeout:10000});
await page.click('css=#hallCats button:text-is("春节")');
await page.waitForFunction(()=>document.querySelectorAll('#hallGrid .hcard[data-id^="festival_"]').length===60,
  undefined,{timeout:10000});
const result=await page.evaluate(()=>({
  url:location.href,
  selected:document.querySelector('#hallCats button.on')?.innerText.trim(),
  count:document.querySelectorAll('#hallGrid .hcard[data-id^="festival_"]').length,
  names:[...document.querySelectorAll('#hallGrid .hcard[data-id^="festival_"] b')].slice(0,12).map(e=>e.innerText.trim())
}));
if(result.selected!=='春节'||result.count!==60)throw new Error('Unexpected running mall '+JSON.stringify(result));
await page.screenshot({path:'E:/maopi-house/docs/recovery-qa/festival-shop-running.png'});
console.log('RUNNING_FESTIVAL_PREVIEW',JSON.stringify(result));
