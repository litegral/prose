// Prose on a tablet that got its settings from a computer, which already has the note list.
const { run, sleep, fs } = require('./lib.cjs');
run('tablet', 60000, async (a) => {
  const { ev, P, r } = a;
  const check = (name, value) => (value ? r(name, 'ok') : console.log('FAIL', name, JSON.stringify(value)));
  const shot = async (n) => {
    const x = await a.c.send('Page.captureScreenshot', { format: 'png' });
    if (x.result) fs.writeFileSync('ph-' + n + '.png', Buffer.from(x.result.data, 'base64'));
  };
  await a.c.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 2, mobile: true });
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
  const file = () => ev(`app.workspace.getActiveFile()?.path ?? null`);

  check('a tablet', await ev(`document.body.hasClass('is-tablet')`));
  check('the note list is there', await ev(`app.workspace.getLeavesOfType('litegral-notes').length===1&&!!document.querySelector('.litegral-note-card')?.offsetParent`));
  check('no phone layout', await ev(`!document.body.hasClass('litegral-phone')&&!document.querySelector('.litegral-back')`));
  await shot('1-list');
  await tap('.litegral-note-card');
  check('a tap opens the note', await file());
  await shot('2-note');
  await ev(`(app.workspace.leftSplit.expand(),1)`);
  await sleep(700);
  await tap('.litegral-home-title');
  check('the name opens the lists', await ev(`!!document.querySelector('.litegral-sheet')`));
  await shot('3-sheet');
  console.log('errors', JSON.stringify(await ev('ERR')));
  if ((await ev('ERR.length')) === 0) console.log('ok');
});
