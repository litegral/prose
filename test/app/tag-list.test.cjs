const { connect, sleep } = require('./cdp.cjs');
const fs = require('fs');
setTimeout(() => {
  console.log('TIMED OUT');
  process.exit(1);
}, 50000);
let fail = 0;
const t = (n, ok, x = '') => {
  if (!ok) fail++;
  console.log(ok ? 'ok' : 'FAIL', n, ok ? '' : JSON.stringify(x));
};
(async () => {
  const c = await connect();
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
  const orig = await c.ev(
    `(async()=>{const o={};for(const f of app.vault.getMarkdownFiles())o[f.path]=await app.vault.read(f);return o})()`,
  );
  const S = () =>
    c.ev(
      `(()=>{const q=s=>[...document.querySelectorAll(s)],col=s=>q(s).map(e=>getComputedStyle(e).color)[0];return{tags:q('.litegral-tag').map(e=>(e.classList.contains('is-folded')?'(folded)':e.innerText.trim())+'|'+e.title),act:q('.litegral-tag.is-active').map(e=>e.innerText),cards:q('.litegral-note-title').map(e=>e.innerText),title:document.querySelector('.litegral-list-title').innerText,notes:col('.workspace-tab-header[data-type="litegral-notes"] .workspace-tab-header-inner-title'),tag:col('.litegral-tag.is-active'),nav:q('.mod-left-split .workspace-tab-header').filter(e=>e.offsetParent).map(e=>e.dataset.type)}})()`,
    );
  const click = async (s) => {
    const r = await c.ev(
      `(()=>{const e=document.querySelector(${JSON.stringify(s)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`,
    );
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await c.send('Input.dispatchMouseEvent', { type, x: r[0], y: r[1], button: 'left', clickCount: 1 });
    await sleep(500);
  };
  const shot = async (n) => {
    const r = await c.send('Page.captureScreenshot', { clip: { x: 0, y: 0, width: 900, height: 600, scale: 1 } });
    fs.writeFileSync(process.cwd() + '/tags-' + n + '.png', Buffer.from(r.result.data, 'base64'));
  };
  const add = (p, x) =>
    c.ev(`app.vault.process(app.vault.getFileByPath('${p}'),d=>d+${JSON.stringify(x)}).then(()=>1)`);
  await c.ev(`(app.plugins.plugins['prose-by-litegral'].tagList.open.clear(),1)`);
  let a = await S();
  t('no tags at first', !a.tags.length && a.cards.length === 7, a);
  try {
    await c.ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Weekly review.md')).then(()=>1)`);
    await add('Groceries.md', '\n#home');
    await add('Weekly review.md', '\n#work #Work/ideas');
    await add('Reading list.md', '\n#work/ideas #reading');
    await add('Other.md', '\n#work-log');
    await sleep(1200);
    await c.ev(`app.workspace.ensureSideLeaf('tag','left',{active:false,reveal:false}).then(()=>1)`);
    await sleep(300);
    a = await S();
    t(
      'tags appear live, sorted, nested',
      /^Home\|#home,Reading\|#reading,Work\|#work,\(folded\)\|#[Ww]ork\/ideas,Work-log\|#work-log$/.test(a.tags.join()),
      a.tags,
    );
    t('own Tags panel hidden', !a.nav.includes('tag'), a.nav);
    await click('[data-tag="work"]');
    a = await S();
    t('work: both notes, incl nested', a.cards.sort().join() === 'Reading list,Weekly review' && a.title === 'Work', a);
    t(
      'tag bright, Notes muted',
      a.tag !== a.notes && a.act.join() === 'Work' && a.tags.some((x) => /^Ideas\|/.test(x)),
      a,
    );
    await shot('work');
    await click('[data-tag="home"]');
    a = await S();
    t('home', a.cards.join() === 'Groceries' && a.title === 'Home', a);
    await click('.litegral-list-header .litegral-new-note');
    a = await S();
    t('new note shows while filtered', a.cards.length === 2 && a.act.join() === 'Home', a);
    await click('.workspace-tab-header[data-type="search"]');
    a = await S();
    t('search title', a.title === 'Search', a.title);
    await click('[data-tag="home"]');
    a = await S();
    t('tag from Search opens list', a.title === 'Home' && a.cards.includes('Groceries'), a);
    await c.ev(
      `app.workspace.getMostRecentLeaf(app.workspace.rootSplit).openFile(app.vault.getFileByPath('Weekly review.md')).then(()=>1)`,
    );
    await sleep(1200);
    await click('.workspace-tab-header[data-type="litegral-notes"]');
    a = await S();
    t('Notes shows all', a.cards.length === 7 && a.title === 'Notes' && !a.act.length, a);
    await click('[data-tag="home"]');
    await c.ev(`app.vault.process(app.vault.getFileByPath('Groceries.md'),d=>d.replace('\\n#home','')).then(()=>1)`);
    await sleep(1000);
    a = await S();
    t('last use removed: all notes again', a.cards.length === 7 && a.title === 'Notes' && a.tags.length === 4, a);
    await add('Other.md', '\n' + Array.from({ length: 40 }, (_, i) => '#t' + i).join(' '));
    await sleep(1000);
    const o = await c.ev(
      `(()=>{const e=document.querySelector('.litegral-tags'),v=document.querySelector('.workspace-sidedock-vault-profile').getBoundingClientRect(),r=e.getBoundingClientRect();return[e.scrollHeight>e.clientHeight,r.bottom<=v.top+1,r.width,document.querySelector('.litegral-tag').offsetHeight]})()`,
    );
    t('many tags scroll above vault row', o[0] && o[1] && o[3] === 28, o);
  } finally {
    await c.ev(
      `(async()=>{const o=${JSON.stringify(orig)};for(const p in o)await app.vault.modify(app.vault.getFileByPath(p),o[p]);app.workspace.detachLeavesOfType('tag');const n=app.workspace.getLeavesOfType('litegral-notes')[0];await app.workspace.revealLeaf(n)})()`,
    );
    await sleep(1200);
  }
  console.log(fail, 'failed');
  c.send('Browser.close');
  await sleep(1000);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
