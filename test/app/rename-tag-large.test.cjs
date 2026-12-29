const { run, sleep, fs } = require('./lib.cjs');
run('qs', 58000, async (a) => {
  const { ev, r, P, V, vault, c } = a;
  let bad = 0;
  const ok = (n, v, x = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x).slice(0, 600));
  };
  await ev(
    `(async()=>{for(let i=0;i<500;i++)await app.vault.create('N'+i+'.md','# N'+i+'\\n#big'+(i%2?'/sub':'')+'\\n'+'Some words here. '.repeat(100))})()`,
  );
  await sleep(3500);
  const disk = (n) => fs.readFileSync(vault + n + '.md', 'utf8');
  const ren = async (t, n) => {
    const j = ev(
      `(async()=>{const {tagList}=${P};const t=performance.now();let long=0;let l=t;const iv=setInterval(()=>{const n=performance.now();long=Math.max(long,n-l);l=n},10);document.querySelector('[data-tag="${t}"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));await new Promise(r=>setTimeout(r,150));[...document.querySelectorAll('.menu .menu-item')].find(e=>e.innerText.trim()==='Rename').click();await new Promise(r=>setTimeout(r,200));const i=document.querySelector('.litegral-lock-modal input');i.value='${n}';i.dispatchEvent(new Event('input'));await new Promise(r=>setTimeout(r,200));window.SAID=document.querySelector('.litegral-lock-text').textContent;window.MID='';const mid=setInterval(()=>{const said=[...document.querySelectorAll('.notice')].map(e=>e.textContent).find(s=>/ of 500$/.test(s));if(said)window.MID=said},50);setTimeout(()=>clearInterval(mid),20000);const s=performance.now();document.querySelector('.litegral-lock-modal form').requestSubmit();for(let k=0;k<900&&!document.querySelector('.litegral-undo');k++)await new Promise(r=>setTimeout(r,20));clearInterval(iv);return[Math.round(performance.now()-s),Math.round(long),[...document.querySelectorAll('.notice')].pop()?.innerText]})()`,
    );
    return j;
  };
  r('500 notes: ms, longest pause ms', await ren('big', 'huge'));
  const w = await ev('[SAID,MID]');
  ok('warns and counts', /about 8 seconds/.test(w[0]) && /^Renaming the tag… \d+ of 500$/.test(w[1]), w);
  r('texts', w);
  let n = 0;
  for (let i = 0; i < 500; i++) if (disk('N' + i).split('\n')[1] === '#huge' + (i % 2 ? '/sub' : '')) n++;
  ok('all changed', n === 500, n);
  await ev(`app.vault.process(app.vault.getFileByPath('N3.md'),d=>d+'later')`);
  await ev(`app.vault.delete(app.vault.getFileByPath('N4.md'))`);
  await ev(`(document.querySelector('.litegral-undo').click(),1)`);
  for (
    let k = 0;
    k < 150 && !(await ev(`[...document.querySelectorAll('.notice')].some(e=>/^Undone/.test(e.innerText))`));
    k++
  )
    await sleep(100);
  r('undo says', await ev(`[...document.querySelectorAll('.notice')].map(e=>e.innerText).pop()`));
  ok('edited note keeps its words', disk('N3').includes('#huge/sub') && disk('N3').endsWith('later'));
  ok('the others are back', disk('N5').includes('#big/sub') && disk('N498').includes('#big\n'));
  ok('deleted stays deleted', !fs.existsSync(vault + 'N4.md'));
  // a note whose result would not be right is left alone
  await ev(
    `(()=>{const m=app.metadataCache,o=m.computeMetadataAsync;m.computeMetadataAsync=async function(b){const text=new TextDecoder().decode(b);const x=await o.call(this,b);if(text.includes('# N8\\n')&&x?.tags?.some(t=>t.tag.startsWith('#fine')))return{};return x};document.querySelectorAll('.notice').forEach(e=>e.remove());return 1})()`,
  );
  r('one refuses', await ren('big', 'fine'));
  ok('left alone', disk('N8').includes('#big\n') && disk('N10').includes('#fine\n'));
  console.log(bad + ' failed');
});
