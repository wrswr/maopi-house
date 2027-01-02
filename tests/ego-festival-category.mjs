// Run through Ego: ego-browser nodejs -e "await import('file:///E:/maopi-house/tests/ego-festival-category.mjs')"
const task=await useTaskSpace('春节商城分类回归');
const page=task.page('p1');
await page.snapshot();
// This test does not claim or alter the unrelated offline-reward modal.
await page.evaluate(()=>{const modal=document.querySelector('#modal');if(modal)modal.style.display='none'});
await page.click('css=#tabs button:text-is("商城")');
await page.waitForFunction(()=>document.querySelector('#hall')?.classList.contains('open'),undefined,{timeout:10000});
await page.click('css=#hallCats button:text-is("春节")');
await page.waitForFunction(()=>document.querySelectorAll('#hallGrid .hcard[data-id^="festival_"]').length===60,
  undefined,{timeout:10000});
const result=await page.evaluate(()=>{
  const categories=[...document.querySelectorAll('#hallCats button')].map(b=>b.innerText.trim());
  const ids=[...document.querySelectorAll('#hallGrid .hcard[data-id]')].map(card=>card.dataset.id);
  return {categories,selected:document.querySelector('#hallCats button.on')?.innerText.trim(),
    count:ids.length,festivalCount:ids.filter(id=>id.startsWith('festival_')).length,
    uniqueCount:new Set(ids).size,oldCategoryPresent:categories.includes('春节元宵')};
});
if(result.selected!=='春节'||result.count!==60||result.festivalCount!==60||
   result.uniqueCount!==60||result.oldCategoryPresent){
  throw new Error('Festival mall category failed '+JSON.stringify(result));
}
await page.screenshot({path:'E:/maopi-house/docs/recovery-qa/festival-shop-category.png'});
console.log('EGO_FESTIVAL_CATEGORY_OK',JSON.stringify(result));
