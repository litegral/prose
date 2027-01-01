const { connect, sleep } = require('./cdp.cjs');
const fs = require('fs');
setTimeout(() => {
  console.log('TIMED OUT');
  process.exit(1);
}, 58000);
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
        .ev(`!!(window.app?.workspace?.layoutReady&&document.querySelector('.litegral-note-card'))`)
        .catch(() => 0));
      i++
    )
      await sleep(250);
    await c.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await sleep(500);
  };
  await ready();
  const F = 'Trip photos.md',
    orig = await c.ev(`app.vault.read(app.vault.getFileByPath('${F}'))`),
    PL = `app.plugins.plugins['prose-by-litegral']`;
  const shot = async (n, w = 1000) => {
    const r = await c.send('Page.captureScreenshot', { clip: { x: 0, y: 0, width: w, height: 700, scale: 1 } });
    fs.writeFileSync(process.cwd() + '/opts-' + n + '.png', Buffer.from(r.result.data, 'base64'));
  };
  const bar = () =>
    c.ev(
      `(()=>{const b=document.querySelector('.mod-root .workspace-tab-header-container'),o=e=>e?+getComputedStyle(e).opacity:null;return{on:document.body.classList.contains('litegral-focus'),kids:[...b.children].map(o),y:document.querySelector('.mod-root .workspace-leaf.mod-active .cm-content').getBoundingClientRect().top}})()`,
    );
  const mouse = (x, y) => c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const set = (k, v) => c.ev(`${PL}.setOption('${k}',${v}).then(()=>1)`);
  try {
    await c.ev(
      `(async()=>{const l=app.workspace.getMostRecentLeaf(app.workspace.rootSplit);await l.openFile(app.vault.getFileByPath('${F}'));app.workspace.setActiveLeaf(l,{focus:true});app.commands.executeCommandById('app:toggle-left-sidebar');app.workspace.leftSplit.expand();const e=app.workspace.activeEditor.editor;e.setCursor({line:e.lastLine(),ch:e.getLine(e.lastLine()).length});e.focus()})()`,
    );
    await c.ev(
      `(()=>{if(document.body.classList.contains('litegral-nav-hidden')){app.workspace.leftSplit.toggle();app.workspace.leftSplit.toggle()}})()`,
    );
    await sleep(600);
    await c.ev(`(${PL}.pageCursor=()=>({x:700,y:450}),1)`);
    await c.ev(`app.workspace.activeEditor.editor.focus()`);
    await mouse(800, 400);
    await mouse(820, 420);
    await sleep(400);
    await c.ev(`(app.workspace.leftSplit.collapse(),addEventListener('blur',e=>{if(e.target===window)e.stopImmediatePropagation()},true),app.workspace.activeEditor.editor.focus(),1)`);
    await sleep(700);
    await c.ev(`(window.__cur={x:500,y:500},${PL}.features.find(f=>f[0]==='focusMode')[1].cursor=()=>window.__cur,1)`);
    let a = await bar();
    t('bar visible first', !a.on, a);
    const y = a.y;
    await c.ev(`(app.workspace.activeEditor.editor.focus(),1)`);
    await c.send('Input.insertText', { text: ' hello' });
    await sleep(500);
    a = await bar();
    t('typing hides whole bar, text stays', a.on && a.kids.every((o) => o === 0) && a.y === y, a);
    await shot('focus');
    await mouse(820, 420);
    await sleep(100);
    t('no movement keeps it', (await bar()).on);
    await mouse(840, 430);
    await sleep(400);
    a = await bar();
    t('mouse brings it back', !a.on && a.kids[1] === 1, a);
    await c.send('Input.insertText', { text: 'a' });
    await sleep(500);
    const h1 = (await bar()).on;
    await c.ev(`(window.__cur={x:500,y:10},1)`);
    await sleep(350);
    t('moving over the drag area brings it back', h1 && !(await bar()).on);
    await c.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Backspace',
      code: 'Backspace',
      windowsVirtualKeyCode: 8,
    });
    await sleep(150);
    t('deleting counts as typing', (await bar()).on);
    await c.ev(
      `app.workspace.getMostRecentLeaf(app.workspace.rootSplit).openFile(app.vault.getFileByPath('Other.md')).then(()=>1)`,
    );
    await sleep(300);
    t('opening a note ends it', !(await bar()).on);
    await c.ev(
      `app.workspace.getMostRecentLeaf(app.workspace.rootSplit).openFile(app.vault.getFileByPath('${F}')).then(()=>app.workspace.activeEditor.editor.focus())`,
    );
    await sleep(300);
    await set('focusMode', false);
    await c.send('Input.insertText', { text: 'x' });
    await sleep(150);
    t('focus mode off', !(await bar()).on);
    await set('focusMode', true);
    await c.ev(`(app.workspace.leftSplit.expand(),1)`);
    await sleep(700);
    t('square editor at first', await c.ev(`document.body.classList.contains('litegral-no-rounded-editor')`));
    await set('roundedEditor', true);
    const M = () =>
      c.ev(
        `(()=>{const q=s=>document.querySelector(s),b=s=>{const e=q(s);if(!e||!e.getClientRects().length)return null;const r=e.getBoundingClientRect();return[r.left,r.top,r.width,r.height].map(Math.round).join()};const l='.mod-root .workspace-leaf.mod-active ';return{nav:b('.mod-left-split .workspace-tab-header-container'),btn:b('.mod-left-split .workspace-tab-header'),head:b('.litegral-list-header'),root:b('.mod-root'),hist:b('.litegral-history'),row:b(l+'.view-header'),tags:!!q('.litegral-tags')?.getClientRects().length,hash:document.querySelectorAll(l+'.litegral-tag-hash').length,imgs:document.querySelectorAll('.litegral-note-images img').length,radius:getComputedStyle(q('.mod-root .workspace-tab-container')).borderStartStartRadius,tab:getComputedStyle(q('.mod-root .workspace-tab-header-inner')).borderRadius,plus:getComputedStyle(q('.mod-root .workspace-tab-header-new-tab')).opacity,vault:getComputedStyle(q('.workspace-drawer-vault-actions')).opacity,status:[...document.querySelectorAll('.status-bar > *')].filter(e=>e.getClientRects().length).length}})()`,
      );
    await c.ev(
      `(()=>{const e=app.workspace.activeEditor.editor;e.replaceRange('\\n\\n#music',{line:e.lastLine(),ch:e.getLine(e.lastLine()).length})})()`,
    );
    await sleep(2800);
    await mouse(800, 500);
    await mouse(700, 450);
    await sleep(700);
    const on = await M();
    t(
      'starting state',
      on.hash === 1 && on.imgs === 2 && on.tags && on.head && on.hist && !on.row && on.plus === '0',
      on,
    );
    const exp = {
      tagIcons: (o) => o.hash === 0,
      tagList: (o) => !o.tags && o.nav === on.nav,
      cardImages: (o) => o.imgs === 0,
      quietVault: (o) => o.vault === '1',
      roundedEditor: (o) => o.radius === '0px',
      separateTabs: (o) => o.tab !== on.tab,
      compactTop: (o) => !o.hist && !!o.row,
      nearTop: (o) => o.plus === '1',
      quietStatus: (o) => o.status > on.status,
      panes: (o) => !o.head && !o.tags && o.root.split(',')[0] === '300',
    };
    for (const [k, f] of Object.entries(exp)) {
      await set(k, false);
      await sleep(450);
      const o = await M();
      await set(k, true);
      await sleep(450);
      const b = await M();
      t(k + ' off, then back', f(o) && JSON.stringify(b) === JSON.stringify(on), { o, b, on });
    }
    // titles off: rename must not follow
    await set('titles', false);
    t('blank notes depend on titles', await c.ev(`!${PL}.isOn('blankNotes')`));
    const n0 = await c.ev(`app.vault.getMarkdownFiles().length`);
    await c.ev(`app.commands.executeCommandById('file-explorer:new-file')`);
    await sleep(600);
    const nf = await c.ev(
      `(async()=>{const f=app.workspace.getActiveFile();return[f.basename,await app.vault.read(f)]})()`,
    );
    t('titles off: plain new note', /^Untitled/.test(nf[0]) && nf[1] === '', nf);
    await c.ev(
      `(async()=>{const f=app.workspace.getActiveFile();if(/^Untitled/.test(f.basename))await app.vault.delete(f)})()`,
    );
    await set('titles', true);
    await c.ev(
      `(async()=>{for(const k of ${JSON.stringify(['titles', 'tagIcons', 'panes', 'cardImages', 'quietVault', 'roundedEditor', 'separateTabs', 'compactTop', 'nearTop', 'quietStatus', 'focusMode'])})await ${PL}.setOption(k,false)})()`,
    );
    await c.ev(
      `app.workspace.getMostRecentLeaf(app.workspace.rootSplit).openFile(app.vault.getFileByPath('${F}')).then(()=>1)`,
    );
    await sleep(500);
    await shot('alloff');
    await c.ev(`app.commands.executeCommandById('app:reload')`).catch(() => {});
    c.close();
    await sleep(1500);
    c = await connect();
    await ready();
    const p = await M();
    t('choices survive reload', !p.head && !p.hist && p.imgs === 0 && p.radius === '0px', p);
    await c.ev(`(app.setting.open(),app.setting.openTabById('prose-by-litegral'),1)`);
    await sleep(500);
    const T = () =>
      c.ev(
        `[...app.setting.activeTab.containerEl.querySelectorAll('.setting-item:not(.setting-item-heading)')].filter(e=>!['Password','Windows Hello','Lock automatically','Templates folder'].includes(e.querySelector('.setting-item-name').textContent)).map(e=>[e.querySelector('.setting-item-name').textContent,!!e.querySelector('.checkbox-container.is-enabled'),e.classList.contains('is-disabled')])`,
      );
    let s = await T();
    t('page: 30 switches, 6 unavailable', s.length === 30 && s.filter((x) => x[2]).length === 6, s);
    await c.ev(
      `(async()=>{for(let i=0;i<30;i++){const e=[...app.setting.activeTab.containerEl.querySelectorAll('.setting-item:not(.setting-item-heading)')].filter(e=>!['Password','Windows Hello','Lock automatically','Templates folder'].includes(e.querySelector('.setting-item-name').textContent))[i].querySelector('.checkbox-container:not(.is-enabled)');if(e){e.click();await new Promise(r=>setTimeout(r,120))}}})()`,
    );
    await sleep(500);
    s = await T();
    t(
      'clicking switches turns all on',
      s.every((x) => x[1] && !x[2]),
      s,
    );
    // search, and all at once
    const E = 'app.setting.activeTab.containerEl';
    const find = (q) => c.ev(`(()=>{const i=${E}.querySelector('.litegral-settings-bar input');i.value='${q}';i.dispatchEvent(new Event('input'));return [...${E}.querySelectorAll('.litegral-settings-group .setting-item')].filter(e=>e.offsetParent).map(e=>e.querySelector('.setting-item-name').textContent).join()+(${E}.querySelector('.litegral-settings-empty').offsetParent?'EMPTY':'')})()`);
    const press = (label) => c.ev(`(async()=>{const b=[...${E}.querySelectorAll('.litegral-settings-bar button')].find(e=>e.textContent==='${label}');const was=b.disabled;b.click();await new Promise(r=>setTimeout(r,700));return was})()`);
    const saved = () => c.ev(`${PL}.loadData().then(d=>JSON.stringify(d.options))`);
    let q = await find('SLASH'); t('search finds one', q === 'Writing,Slash menu', q);
    q = await find('sidebar tags'); t('search by words', /Tags in the sidebar/.test(q) && !/Slash/.test(q), q);
    q = await find('zzz'); t('search finds nothing', q === 'EMPTY', q);
    q = await find(''); t('search emptied', q.split(',').length >= 30, q);
    await c.ev(`${PL}.setOptions({outline:false,lowercase:false}).then(()=>app.setting.activeTab.display())`); await sleep(400);
    const own = await saved();
    await press('Disable all'); s = await T(); t('disable all', s.length === 30 && s.every((x) => !x[1]), s);
    t('nothing left on the page', await c.ev(`![...document.querySelectorAll('.litegral-media-button,.litegral-tags,.litegral-toc')].some(e=>e.offsetParent)`)); t('off is off', await press('Disable all') === true);
    await c.ev(`([...activeDocument.querySelectorAll('.notice a')].at(-1).click(),1)`); await sleep(700);
    s = await T(); t('undo', (await saved()) === own && s.filter((x) => !x[1]).length === 2, [await saved(), own]);
    await press('Enable all'); s = await T(); t('enable all', s.every((x) => x[1] && !x[2]), s);
    await c.ev(`(${PL}.setOptions({lowercase:false}).then(()=>app.setting.activeTab.display()),activeDocument.querySelectorAll('.notice').forEach(e=>e.remove()),1)`); await sleep(500);
    await c.ev(`(${E}.scrollTop=0,1)`);
    const pages = (await (await fetch(`http://127.0.0.1:${process.env.PORT}/json`)).json()).filter((p) => p.type === 'page');
    const own_ = pages.find((p) => /settings/i.test(p.title)) ?? pages.find((p) => p.url === 'about:blank');
    const r = !own_ ? await c.send('Page.captureScreenshot') : await new Promise((done) => {
      const ws = new WebSocket(own_.webSocketDebuggerUrl);
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot' }));
      ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) { ws.close(); done(d); } };
    });
    fs.writeFileSync(process.cwd() + '/opts-page.png', Buffer.from(r.result.data, 'base64'));
    await c.ev(`app.setting.close()`);
    await sleep(500);
    const z = await M();
    t(
      'layout fully back',
      ['nav', 'head', 'root', 'hist', 'radius', 'tab', 'imgs', 'tags'].every((k) => z[k] === on[k]),
      { z, on },
    );
    const d = await c.ev(`${PL}.loadData()`);
    t('data kept', d.notesPanelAdded === true && d.options.panes === true, d);
  } finally {
    await c.ev(`app.vault.modify(app.vault.getFileByPath('${F}'),${JSON.stringify(orig)}).then(()=>1)`);
    await sleep(1100);
  }
  console.log(fail, 'failed');
  c.send('Browser.close');
  await sleep(900);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
