const { connect, sleep } = require('./cdp.cjs');
const fs = require('fs');
setTimeout(() => {
  console.log('TIMEOUT');
  process.exit(1);
}, 45000);
let bad = 0;
const t = (n, v, x) => {
  if (!v) bad++;
  console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
};
(async () => {
  const V = 'obs/vault/';
  fs.writeFileSync(V + 'zebra 10.md', '# zebra 10\n#work/ideas #neuroscience\n');
  fs.writeFileSync(V + 'Zebra 2.md', '# Zebra 2\n#neuroscience\n');
  const old = new Date('2020-05-06');
  fs.utimesSync(V + 'Zebra 2.md', old, old);
  const c = await connect();
  for (
    let i = 0;
    i < 80 &&
    !(await c.ev(`!!(window.app?.workspace?.layoutReady&&app.plugins.plugins['prose-by-litegral'])`).catch(() => 0));
    i++
  )
    await sleep(250);
  await sleep(1500);
  await c.ev(
    `(document.body.classList.contains('litegral-nav-hidden')&&(document.body.classList.remove('litegral-nav-hidden'),app.saveLocalStorage('litegral-style:nav-hidden','no')),app.workspace.leftSplit.expand(),app.workspace.requestResize(),1)`,
  );
  await sleep(400);
  await c.ev(
    `(()=>{const P=app.plugins.plugins['prose-by-litegral'];window.cur={x:700,y:400};document.addEventListener('mousemove',e=>{if(!window.lost)window.cur={x:e.clientX,y:e.clientY}},{capture:true});P.pageCursor=()=>window.cur})()`,
  );
  const P = `app.plugins.plugins['prose-by-litegral']`;
  const s = () =>
    c.ev(
      `(()=>{const h=document.querySelector('.litegral-list-heading');return{title:h.innerText.trim(),icon:h.querySelector('.litegral-list-icon svg')?.classList.value,menu:h.classList.contains('has-menu'),arrow:+getComputedStyle(h.querySelector('.litegral-list-arrow')).opacity,cards:[...document.querySelectorAll('.litegral-note-card')].map(e=>e.querySelector('.litegral-note-title').innerText),dates:[...document.querySelectorAll('.litegral-note-date')].map(e=>e.innerText),align:Math.round(document.querySelector('.litegral-list-icon').getBoundingClientRect().left-document.querySelector('.litegral-note-title').getBoundingClientRect().left)}})()`,
    );
  const pos = (q) => c.ev(`(()=>{const r=${q}.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`);
  const mouse = async (q, click = 1) => {
    const [x, y] = await pos(q);
    await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    if (click)
      for (const type of ['mousePressed', 'mouseReleased'])
        await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    await sleep(300);
  };
  const q = (x) => `document.querySelector('${x}')`;
  const item = (n) => `[...document.querySelectorAll('.menu-item')].find(e=>e.innerText.trim()==='${n}')`;
  const shot = async (n) => {
    await c.send('Page.bringToFront');
    const r = await Promise.race([
      c.send('Page.captureScreenshot', { clip: { x: 0, y: 0, width: 520, height: 330, scale: 1 } }),
      sleep(4000),
    ]);
    if (!r) return console.log('no screenshot', n);
    fs.writeFileSync('order-' + n + '.png', Buffer.from(r.result.data, 'base64'));
  };
  const sorted = (a) => [...a].sort((x, y) => x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' }));
  await mouse(q('.mod-root .workspace-tab-container'), 0);
  let a = await s();
  t('notes heading', a.title === 'Notes' && /notebook/.test(a.icon) && a.menu && a.arrow === 0 && a.align === 0, a);
  await shot('rest');
  await mouse(q('.litegral-list-heading'));
  a = await s();
  t(
    'every item has an icon',
    await c.ev(`[...document.querySelectorAll('.menu-item')].every(e=>e.querySelector('.menu-item-icon svg'))`),
  );
  t(
    'menu opens, arrow shows',
    a.arrow === 1 &&
      (await c.ev(
        `document.querySelectorAll('.menu-item').length===3&&${item('Newest first')}.querySelector('.mod-checked,.menu-item-icon.mod-checked')!==null`,
      )),
    a,
  );
  await shot('menu');
  await mouse(item('Title A to Z'));
  a = await s();
  t(
    'by title',
    a.cards.join() === sorted(a.cards).join() && a.cards.indexOf('Zebra 2') < a.cards.indexOf('zebra 10'),
    a.cards,
  );
  await mouse('[...document.querySelectorAll(".litegral-new-note")][0]');
  await sleep(500);
  a = await s();
  t('new note on top in title order', a.cards[0].startsWith('Untitled'), a.cards);
  await c.ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Other.md'))`);
  await sleep(900);
  await mouse(q('.litegral-list-heading'));
  await mouse(item('Recently edited'));
  a = await s();
  t('by edited, edited date', a.cards.at(-1) === 'Zebra 2' && a.dates.at(-1) === '6 May 2020', a);
  await mouse(q('[data-tag="neuroscience"]'));
  a = await s();
  t('tag heading', a.title === 'Neuroscience' && a.icon && a.cards.join() === 'zebra 10,Zebra 2' && a.menu, a);
  const ic = a.icon;
  await c.ev(`${P}.tagIcons.set('neuroscience','lucide-rocket')`);
  await sleep(300);
  a = await s();
  t('changed icon follows', /rocket/.test(a.icon) && ic !== a.icon, a.icon);
  await c.ev(`${P}.tagIcons.set('neuroscience',null)`);
  await sleep(300);
  await mouse(q('.mod-root .workspace-tab-container'), 0);
  await shot('tag');
  await mouse(q('[data-tag="work"]'));
  await mouse(q('[data-tag="work/ideas"]'));
  a = await s();
  t('nested tag short', a.title === 'Ideas', a.title);
  await mouse(q('.workspace-tab-header[data-type="search"]'));
  a = await s().catch(() => null);
  const h = await c.ev(
    `(()=>{const h=document.querySelector('.litegral-list-heading');return[h.innerText.trim(),h.classList.contains('has-menu'),!!h.querySelector('.litegral-list-icon svg')]})()`,
  );
  t('search: icon, no menu', h.join() === 'Search,false,true', h);
  await mouse(q('.litegral-list-heading'));
  t('search heading opens nothing', await c.ev(`!document.querySelector('.menu')`));
  await mouse(q('.workspace-tab-header[data-type="litegral-notes"]'));
  await c.ev(`app.plugins.disablePlugin('prose-by-litegral').then(()=>app.plugins.enablePlugin('prose-by-litegral'))`);
  await sleep(1300);
  await c.ev(`(app.plugins.plugins['prose-by-litegral'].pageCursor=()=>window.cur,1)`);
  t('order remembered', await c.ev(`${P}.noteOrder==='edited'`));
  // merged icon
  const G = () =>
    c.ev(
      `(()=>{const b=document.querySelector('.workspace > .sidebar-toggle-button.mod-left'),g=b.querySelector('.litegral-toggle-badge'),s=b.querySelector('.clickable-icon > svg'),o=e=>e?+getComputedStyle(e).opacity:null,i=document.querySelector('.litegral-list-icon'),r=e=>{const x=e.getBoundingClientRect();return[x.left+x.width/2,x.top+x.height/2].map(Math.round).join()};return{badge:o(g),side:o(s),icon:g.querySelector('svg')?.classList.value,head:!!i.getClientRects().length,same:r(g.firstChild)===r(s),n:document.querySelectorAll('.litegral-toggle-badge').length}})()`,
    );
  const root = q('.mod-root .workspace-tab-container'),
    tg = q('.workspace > .sidebar-toggle-button.mod-left');
  await mouse(q('[data-tag="neuroscience"]'));
  await mouse(root, 0);
  let g = await G();
  t('3 panes: normal button, icon in heading', g.badge === 0 && g.side > 0.5 && g.head && g.n === 1, g);
  await mouse(tg);
  await mouse(root, 0);
  await sleep(200);
  g = await G();
  t('2 panes: tag icon in the button', g.badge === 1 && g.side === 0 && !g.head && g.icon && g.same, g);
  await shot('two');
  await c.ev(
    `(window.LOG=[],['mouseenter','mouseleave'].forEach(n=>document.querySelector('.workspace > .sidebar-toggle-button.mod-left').addEventListener(n,e=>LOG.push(n+' '+e.clientX+','+e.clientY))),addEventListener('blur',()=>LOG.push('blur')),document.addEventListener('mousemove',e=>LOG.push('move '+e.clientX+','+e.clientY),true),1)`,
  );
  await mouse(tg, 0);
  await sleep(200);
  g = await G();
  if (g.badge) console.log('LOG', JSON.stringify(await c.ev('window.LOG')));
  t('hover: sidebar icon', g.badge === 0 && g.side > 0.5, g);
  await shot('twohover');
  await mouse(tg);
  await mouse(root, 0);
  await sleep(300);
  g = await G();
  t('sidebar closed: normal button', g.badge === 0 && g.side > 0.5, g);
  await mouse(tg);
  await sleep(300);
  g = await G();
  t('3 panes again', g.head && g.side > 0.5, g);
  console.log(bad + ' failed');
  c.send('Browser.close');
  await sleep(1000);
  process.exit();
})().catch((e) => {
  console.log('ERR', e);
  process.exit(1);
});
