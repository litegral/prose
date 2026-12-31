// The phone layout, in Obsidian's own imitation of a phone.
const { run, sleep, fs } = require('./lib.cjs');
run('phone', 150000, async (a) => {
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

  check('starts on the notes', await home());
  check('the list fills the screen', await ev(`(()=>{const b=app.workspace.leftSplit.containerEl.getBoundingClientRect();return b.x===0&&b.width===innerWidth})()`));
  check('no bottom bar', await ev(`!document.querySelector('.mobile-navbar')?.offsetParent && getComputedStyle(document.querySelector('.mobile-navbar')).display==='none'`));
  await shot('1-home');

  await tap('.litegral-note-card');
  check('a tap opens the note', !(await home()) && (await file()));
  await shot('2-note');
  await swipe(60, 340);
  check('a swipe goes back', await home());
  await tap('.litegral-note-card');
  await tap('.mod-root .litegral-back');
  check('the back button goes back', await home());

  const before = await ev(`app.vault.getFiles().length`);
  await tap('.litegral-home-new');
  check('new note opens', !(await home()) && /^Untitled/.test(await file()));
  check('ready to type', await ev(`!!document.activeElement?.closest('.cm-content')`));
  await shot('3-new');
  await tap('.mod-root .litegral-back');
  await sleep(2500);
  check('a blank note disappears', (await home()) && (await ev(`app.vault.getFiles().length`)) === before);
  await swipe(340, 60);
  check('nothing behind the list', await home());

  await tap('.litegral-home-new');
  await a.c.send('Input.insertText', { text: 'A thought on the bus' });
  await sleep(300);
  await a.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await a.c.send('Input.insertText', { text: 'Write it down before it goes. #ideas/small' });
  await sleep(1500);
  await shot('4-written');
  await tap('.mod-root .litegral-back');
  await sleep(1000);
  check('a written note stays', await ev(`!!app.vault.getFileByPath('A thought on the bus.md')`));

  await tap('.litegral-home-title');
  check('the sheet lists the tags', await ev(`document.querySelectorAll('.litegral-sheet .litegral-tag').length > 0`));
  await shot('5-sheet');
  await tap('.litegral-sheet .litegral-tag');
  check('a tag filters the list', await ev(`!!${P}.tagList.current && !document.querySelector('.litegral-sheet')`));
  await shot('6-tag');
  await ev(`(app.workspace.collapseOpenDrawer(),1)`);
  check('back shows all notes again', (await home()) && (await ev(`${P}.tagList.current===null`)));

  await tap('.litegral-home-bar > .litegral-home-button:last-child');
  await shot('7-menu');
  await a.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(600);
  check('Escape leaves the list there', await home());
  await tap('.litegral-note-card', true);
  await shot('8-long-press');
  check('a long press opens a menu, not the note', (await home()) && (await ev(`!!document.querySelector('.menu')`)));
  await a.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(700);
  await tap('.litegral-home-bar > .litegral-home-button');
  await shot('9-search');
  await ev(`(app.workspace.collapseOpenDrawer(),1)`);
  await sleep(500);
  check('back from search shows the notes', await ev(`${P}.phone.isHome()&&${P}.phone.isOnNotes()`));

  // Following a link, back goes to the note it was in first.
  await ev(`app.vault.create('Links.md','# Links\\n\\n[[Groceries]]\\n').then(()=>1)`);
  await sleep(500);
  await tap('.litegral-note-card');
  await ev(`app.workspace.openLinkText('Groceries','Links.md').then(()=>1)`);
  await sleep(600);
  await ev(`(app.workspace.collapseOpenDrawer(),1)`);
  await sleep(600);
  check('back from a link', !(await home()) && (await file()) === 'Links.md');
  await ev(`(app.workspace.collapseOpenDrawer(),1)`);
  await sleep(600);
  check('then the list', await home());
  await ev(`app.fileManager.trashFile(app.vault.getFileByPath('Links.md')).then(()=>1)`);
  await sleep(900);
  check('deleting the note stays on the list', await home());
  await ev(`app.workspace.getLeaf(false).openFile(app.vault.getFileByPath('Weekly review.md')).then(()=>1)`);
  await sleep(1300);
  check('a note opened from outside comes to the front', !(await home()));
  await shot('10-review');

  await ev(`(document.body.addClass('theme-dark'),document.body.removeClass('theme-light'),1)`);
  await sleep(400);
  await shot('11-dark-note');
  await ev(`(${P}.phone.goHome(),1)`);
  await sleep(800);
  await shot('12-dark-home');

  await ev(`${P}.setOption('phoneLayout',false).then(()=>1)`);
  await sleep(800);
  check('off brings Obsidian back', await ev(`!document.body.hasClass('litegral-phone')&&!document.querySelector('.litegral-back,.litegral-panel-bar')&&getComputedStyle(document.querySelector('.mobile-navbar')).display!=='none'&&app.vault.getConfig('mobileNativeInterface')===true&&!Object.hasOwn(app.workspace.leftSplit,'onExpand')`));
  await shot('13-off');
  await ev(`${P}.setOption('phoneLayout',true).then(()=>1)`);
  await sleep(1000);
  check('on again', await home());
  console.log('errors', JSON.stringify(await ev('ERR')));
  if ((await ev('ERR.length')) === 0) console.log('ok');
});
