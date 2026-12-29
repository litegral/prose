const { connect, sleep } = require('./cdp.cjs');
const fs = require('fs');
setTimeout(() => {
  console.log('TIMED OUT');
  process.exit(1);
}, 55000);
let fail = 0;
const t = (n, ok, x = '') => {
  if (!ok) fail++;
  console.log(ok ? 'ok' : 'FAIL', n, ok ? '' : JSON.stringify(x));
};
(async () => {
  let c = await connect();
  const ready = async () => {
    for (
      let i = 0;
      i < 80 &&
      !(await c
        .ev(`!!(window.app?.workspace?.layoutReady && document.querySelector('.litegral-note-card'))`)
        .catch(() => false));
      i++
    )
      await sleep(250);
    await c.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await sleep(500);
  };
  const reload = async () => {
    await c.ev(`app.commands.executeCommandById('app:reload')`).catch(() => {});
    c.close();
    await sleep(1500);
    c = await connect();
    await ready();
  };
  await ready();
  await c.ev(
    `app.saveLocalStorage('litegral-style:nav-hidden',null);app.workspace.leftSplit.expand();app.workspace.leftSplit.setSize(335);app.workspace.saveLayout()`,
  );
  await sleep(500);
  await reload();
  const m = () =>
    c.ev(
      `(()=>{const b=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom,v:getComputedStyle(e).visibility}};const p='.mod-left-split ';return {nav:b(p+'.mod-top > .workspace-tab-header-container'),btn:b(p+'.workspace-tab-header'),list:b(p+'.mod-top > .workspace-tab-container'),head:b('.litegral-list-header'),pen:b('.litegral-list-header .litegral-new-note'),title:document.querySelector('.litegral-list-title')?.textContent,vault:b(p+'.workspace-sidedock-vault-profile'),root:b('.mod-root'),card:b('.litegral-note-card'),toggle:b('.sidebar-toggle-button.mod-left'),h:innerHeight,w:innerWidth,sx:[...document.querySelectorAll('.workspace,.mod-left-split,.mod-left-split .workspace-tabs')].map(e=>e.scrollLeft),col:app.workspace.leftSplit.collapsed,size:app.workspace.leftSplit.size}})()`,
    );
  const shot = async (n) => {
    const r = await c.send('Page.captureScreenshot');
    fs.writeFileSync(process.cwd() + '/panes-' + n + '.png', Buffer.from(r.result.data, 'base64'));
  };
  const click = async (x, y) => {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await c.send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: 'left',
        clickCount: 1,
        buttons: type === 'mousePressed' ? 1 : 0,
      });
    await sleep(450);
  };
  const toggle = async () => {
    const { toggle: g } = await m();
    await click((g.l + g.r) / 2, (g.t + g.b) / 2);
  };
  let a = await m();
  t(
    '3 panes side by side',
    a.nav.l === 0 && a.nav.r === 170 && a.list.l === 170 && a.list.r === 470 && a.root.l === 470,
    a,
  );
  t('list first width 300', a.size === 300, a.size);
  t(
    'header, pen in middle',
    a.title === 'Notes' && a.head.b === a.list.t && a.pen.l > a.head.l && a.pen.r < a.head.r,
    a,
  );
  t('heights', a.nav.b === a.h || a.nav.b === a.root.b, a);
  t('vault bottom left', a.vault.l === 0 && a.vault.r === 170 && Math.abs(a.vault.b - a.root.b) < 1, a);
  t(
    'vault row on top',
    await c.ev(`!!document.elementFromPoint(60,${a.vault.b - 18})?.closest('.workspace-sidedock-vault-profile')`),
  );
  t(
    'no scroll',
    a.sx.every((x) => !x),
    a.sx,
  );
  await c.ev(`(async()=>{await app.workspace.getLeaf().openFile(app.vault.getFileByPath('Weekly review.md'))})()`);
  await sleep(500);
  await shot('3');
  await c.ev(`app.changeTheme('moonstone')`);
  await sleep(300);
  await shot('3-light');
  await c.ev(`app.changeTheme('obsidian')`);
  // real clicks on nav: switch to Search and back
  const nav = async (n) => {
    const r = await c.ev(
      `(()=>{const r=[...document.querySelectorAll('.mod-left-split .mod-top .workspace-tab-header')].find(e=>e.innerText.trim()==='${n}').getBoundingClientRect();return [r.left+30,r.top+10]})()`,
    );
    await click(...r);
  };
  await nav('Search');
  a = await m();
  t('search title', a.title === 'Search', a.title);
  await shot('search');
  await nav('Notes');
  a = await m();
  t('back to notes', a.title === 'Notes', a.title);
  // drag the edge
  const drag = async (x1, x2) => {
    await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: 400 });
    await c.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: x1,
      y: 400,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    });
    for (let i = 1; i <= 5; i++)
      await c.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: x1 + ((x2 - x1) * i) / 5,
        y: 400,
        button: 'left',
        buttons: 1,
      });
    await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: 400, button: 'left', clickCount: 1 });
    await sleep(400);
  };
  await drag(469, 520);
  a = await m();
  t('drag wider follows mouse', Math.abs(a.root.l - 520) <= 3 && a.nav.r === 170, a.root);
  await drag(a.root.l - 1, 470);
  a = await m();
  t('drag back', Math.abs(a.root.l - 470) <= 3, a.root);
  await c.ev(`app.workspace.leftSplit.setSize(300)`);
  await toggle();
  a = await m();
  t('2 panes', !a.col && a.list.l === 0 && a.root.l === 300 && a.nav.v === 'hidden' && a.vault.v === 'hidden', a);
  await shot('2');
  const tt = await c.ev(
    `(()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('.litegral-list-title'));return r.getBoundingClientRect().left})()`,
  );
  t('title clear of toggle', tt >= a.toggle.r, [tt, a.toggle]);
  await c.ev(`app.workspace.saveLayout()`); // a width set by code is otherwise saved a little later, sometimes after the reload
  await reload();
  a = await m();
  t('2 panes kept after reload', !a.col && a.root.l === 300 && a.size === 300, a);
  await toggle();
  a = await m();
  t('1 pane', a.col && a.root.l === 0, a);
  await shot('1');
  const fr = c.ev(
    `new Promise(r=>{const o=[],s=performance.now(),q=x=>document.querySelector(x).getBoundingClientRect();app.workspace.leftSplit.toggle();const f=()=>{o.push([Math.round(q('.mod-left-split .workspace-tab-header-container').left),Math.round(q('.mod-root').left)]);performance.now()-s<350?requestAnimationFrame(f):r(o)};requestAnimationFrame(f)})`,
  );
  const o = await fr;
  console.log('opening', JSON.stringify(o));
  t('opening is smooth', o.every((v, i) => !i || v[1] >= o[i - 1][1]) && o[0][1] < 200, o);
  a = await m();
  t('3 panes again', !a.col && a.root.l === 470 && a.nav.v === 'visible', a);
  // Pen: real click
  const n = await c.ev(`document.querySelectorAll('.litegral-note-card').length`);
  await click((a.pen.l + a.pen.r) / 2, (a.pen.t + a.pen.b) / 2);
  await sleep(500);
  t('pen adds a note', (await c.ev(`document.querySelectorAll('.litegral-note-card').length`)) === n + 1);
  await click(320, (a.card.t + a.card.b) / 2 + 110);
  await sleep(1200);
  t('blank note gone again', (await c.ev(`document.querySelectorAll('.litegral-note-card').length`)) === n);
  // second panel group below, then plugin off/on
  await c.ev(`app.commands.executeCommandById('app:toggle-left-sidebar')`);
  await sleep(300);
  t(
    'command steps too',
    await c.ev(`document.body.classList.contains('litegral-nav-hidden')&&!app.workspace.leftSplit.collapsed`),
  );
  await c.ev(`app.plugins.disablePlugin('prose-by-litegral')`);
  await sleep(500);
  t(
    'plugin off: normal sidebar',
    await c.ev(
      `!document.querySelector('.litegral-list-header')&&!document.body.classList.contains('litegral-nav-hidden')&&!Object.hasOwn(app.workspace.leftSplit,'toggle')&&document.querySelector('.mod-root').getBoundingClientRect().left===300`,
    ),
  );
  await shot('off');
  await c.ev(`app.plugins.enablePlugin('prose-by-litegral')`);
  await sleep(600);
  a = await m();
  t('plugin on again', a.root.l === 300 && a.head, a);
  await c.ev(`app.workspace.leftSplit.toggle();app.workspace.leftSplit.toggle()`);
  await sleep(500);
  a = await m();
  t('ends with 3', a.root.l === 470, a);
  console.log(fail, 'failed');
  c.send('Browser.close');
  await sleep(1000);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
