// The phone layout in less usual cases: no notes, long names, a phone on its side, many tags.
const { run, sleep, fs } = require('./lib.cjs');
run('phoneedges', 110000, async (a) => {
  const { ev, P, r } = a;
  const check = (name, value) => (value ? r(name, 'ok') : console.log('FAIL', name, JSON.stringify(value)));
  const shot = async (n) => {
    const x = await a.c.send('Page.captureScreenshot', { format: 'png' });
    if (x.result) fs.writeFileSync('ph-' + n + '.png', Buffer.from(x.result.data, 'base64'));
  };
  await a.c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await a.c.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await ev(`(setTimeout(()=>app.emulateMobile(true),50),1)`).catch(() => 0);
  await sleep(7000);
  await ev(`(window.ERR=[],addEventListener('error',e=>ERR.push('uncaught '+e.message)),addEventListener('unhandledrejection',e=>ERR.push('rejection '+(e.reason?.stack||e.reason))),1)`);
  const tap = async (sel, long) => {
    const p = await ev(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>e.offsetParent&&e.getBoundingClientRect().width);if(!e)return null;const b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()`);
    if (!p) throw Error('nothing to tap: ' + sel);
    await a.c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
    await sleep(long ? 800 : 50);
    // Phones say when a press is long. The touches sent here do not.
    if (long) await ev(`(document.elementFromPoint(${p.x},${p.y}).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:${p.x},clientY:${p.y}})),1)`);
    await a.c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(900);
  };
  const swipe = async (from, to, y = 400) => {
    await a.c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] });
    for (let i = 1; i <= 10; i++) {
      await a.c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from + ((to - from) * i) / 10, y }] });
      await sleep(16);
    }
    await a.c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(900);
  };
  const home = () => ev(`${P}.phone.isHome()`);
  const file = () => ev(`app.workspace.getActiveFile()?.path ?? null`);

  const size = (width, height) => a.c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
  const inside = () => ev(`(()=>{const out=[...document.querySelectorAll('.litegral-home-bar *, .litegral-home-new, .litegral-note-card, .litegral-sheet, .litegral-sheet .litegral-tag')].filter(e=>e.offsetParent&&!e.closest('svg')).filter(e=>{const b=e.getBoundingClientRect();return b.width&&(b.left<-1||b.right>innerWidth+1)});return out.map(e=>e.className).join(' ')})()`);

  await ev(`(async()=>{const v=app.vault;await v.create('Long.md','# '+'Averyveryverylongwordwithoutanyspaces'.repeat(4)+'\\n\\nText #'+'longtagname'.repeat(8)+'\\n');for(let i=0;i<30;i++)await v.create('Tag '+i+'.md','# Tag '+i+'\\n\\n#topic'+i+'\\n');return 1})()`);
  await sleep(2500);
  check('long names stay inside', (await inside()) === '');
  await shot('1-long');
  await tap('.litegral-home-title');
  await shot('2-many-tags');
  check('many tags can be scrolled', await ev(`(()=>{const s=document.querySelector('.litegral-sheet'),c=s.querySelector('.modal-content');return s.getBoundingClientRect().top>20&&s.getBoundingClientRect().bottom<=innerHeight+1&&[s,c].some(e=>e.scrollHeight>e.clientHeight+4&&/auto|scroll/.test(getComputedStyle(e).overflowY))})()`));
  check('and stay inside', (await inside()) === '');
  await ev(`(${P}.tagList.select([...${P}.tagList.tags.keys()].find(k=>k.includes('longtagname'))),1)`);
  await a.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(700);
  check('a long tag as the heading stays inside', (await inside()) === '');
  await shot('3-long-tag');
  await ev(`(${P}.tagList.select(null),1)`);

  await size(844, 390);
  await sleep(1200);
  check('on its side: still the list', await home());
  check('on its side: fills the screen', await ev(`(()=>{const b=app.workspace.leftSplit.containerEl.getBoundingClientRect();return b.x===0&&Math.abs(b.width-innerWidth)<2})()`));
  await shot('4-side');
  await tap('.litegral-note-card');
  check('on its side: a note opens', !(await home()));
  await shot('5-side-note');
  await size(390, 844);
  await sleep(1200);
  check('upright again: still the note', !(await home()) && (await file()));
  await tap('.mod-root .litegral-back');

  // A small phone, with bigger text.
  await size(320, 568);
  await ev(`(document.body.style.setProperty('--font-text-size','24px'),1)`);
  await sleep(900);
  check('a small phone', (await inside()) === '');
  await shot('6-small');
  await size(390, 844);
  await ev(`(document.body.style.removeProperty('--font-text-size'),1)`);

  // Two quick taps make one note.
  const before = await ev(`app.vault.getFiles().length`);
  await ev(`(()=>{const b=document.querySelector('.litegral-home-new');b.click();b.click();return 1})()`);
  await sleep(1500);
  check('two quick taps make one note', (await ev(`app.vault.getFiles().length`)) === before + 1);
  await tap('.mod-root .litegral-back');
  await sleep(1500);

  await ev(`(async()=>{for(const f of app.vault.getFiles())await app.vault.delete(f);return 1})()`);
  await sleep(2500);
  check('no notes: the list stays', await home());
  check('no notes: the new note button is there', await ev(`!!document.querySelector('.litegral-home-new')?.offsetParent||getComputedStyle(document.querySelector('.litegral-home-new')).display!=='none'`));
  await shot('7-empty');
  await tap('.litegral-home-new');
  check('the first note', !(await home()) && (await ev(`!!document.activeElement?.closest('.cm-content')`)));
  console.log('errors', JSON.stringify(await ev('ERR')));
  if ((await ev('ERR.length')) === 0) console.log('ok');
});
