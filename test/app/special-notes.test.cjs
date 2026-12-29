const { run, sleep, fs } = require('./lib.cjs');
run('fb', 85000, async (a) => {
  const { ev, r, P, V, vault, shot } = a;
  let bad = 0;
  const ok = (n, v, x = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  };
  const ls = () => fs.readdirSync(vault).filter((f) => /\.md$/.test(f));
  await ev(
    `(async()=>{for(const p of ['daily-notes','templates'])await app.internalPlugins.plugins[p].enable(true)})()`,
  );
  await sleep(400);
  const edit = async (t) => {
    await ev(`(${V}.editor.focus(),${V}.editor.setCursor(0,${V}.editor.getLine(0).length),1)`);
    await a.c.send('Input.insertText', { text: t });
    await ev(`(${V}.editor.setCursor(1,0),1)`);
    await sleep(600);
  };
  const before = ls();
  await ev(`app.commands.executeCommandById('daily-notes')`);
  await sleep(1300);
  await edit(' Tuesday');
  await ev(`app.commands.executeCommandById('daily-notes')`);
  await sleep(900);
  const added = ls().filter((f) => !before.includes(f));
  ok('daily note keeps its name, no second one', added.length === 1 && /^\d{4}-\d\d-\d\d\.md$/.test(added[0]), added);
  fs.writeFileSync(vault + 'README.md', '# My project\ntext\n');
  fs.writeFileSync(vault + 'Normal.md', '# Normal\ntext\n');
  fs.mkdirSync(vault + 'Templates', { recursive: true });
  fs.writeFileSync(vault + 'Templates/Meeting.md', '# Meeting\n#tpltag\n');
  await ev(`(app.internalPlugins.plugins.templates.instance.options.folder='Templates',1)`);
  await sleep(700);
  const open = (n) => ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('${n}.md')).then(()=>1)`);
  await open('README');
  await sleep(300);
  await edit(' x');
  ok('README keeps its name', ls().includes('README.md'));
  await open('Normal');
  await sleep(300);
  await edit(' x');
  ok('normal note still renames', ls().includes('Normal x.md'), ls());
  ok(
    'templates not in list or tags',
    await ev(
      `![...document.querySelectorAll('.litegral-note-title')].some(e=>e.innerText==='Meeting')&&!document.querySelector('[data-tag=tpltag]')`,
    ),
  );
  r(
    'settings saved together',
    await ev(
      `(async()=>{const p=${P};await Promise.all([p.setOption('cardImages',false),p.setNoteOrder('title'),p.tagIcons.set('zzz','lucide-star'),p.tagIcons.set('yyy','lucide-sun')]);const d=await p.loadData();window.D=d;return 1})()`,
    ),
  );
  ok(
    'all kept',
    await ev(
      `D.options.cardImages===false&&D.noteOrder==='title'&&D.tagIcons.zzz&&D.tagIcons.yyy&&D.notesPanelAdded===true`,
    ),
    await ev('D'),
  );
  await ev(`${P}.setNoteOrder('created')`);
  fs.writeFileSync(vault + 'Tagged.md', '# Tagged\n#travel #music #money\n');
  await sleep(3500);
  r(
    'icons',
    await ev(
      `[...document.querySelectorAll('.litegral-tags svg')].map(s=>s.getAttribute('class').replace('svg-icon lucide-',''))`,
    ),
  );
  ok(
    'tag icons without a folder',
    !fs.existsSync(vault + '.obsidian/plugins/prose-by-litegral/icons') &&
      (await ev(`document.querySelectorAll('.litegral-tags svg:not(.lucide-hash)').length>=3`)),
  );
  await ev(`(app.vault.setConfig('showInlineTitle',true),1)`);
  await open('Weekly review');
  await sleep(400);
  const it = () => ev(`getComputedStyle(${V}.inlineTitleEl).display`);
  ok('one title with H1', (await it()) === 'none');
  fs.writeFileSync(vault + 'NoH.md', 'just text\n');
  await sleep(400);
  await open('NoH');
  await sleep(400);
  ok('inline title kept without H1', (await it()) !== 'none');
  await ev(`(app.vault.setConfig('showInlineTitle',false),1)`);
  ok(
    'sort button hidden next to navbar',
    await ev(`getComputedStyle(document.querySelector('.litegral-notes-sort')).display==='none'`),
  );
  await ev(
    `(async()=>{const l=app.workspace.getLeavesOfType('litegral-notes')[0];l.detach();const x=app.workspace.getRightLeaf(false);await x.setViewState({type:'litegral-notes',active:true});app.workspace.rightSplit.expand();await new Promise(r=>setTimeout(r,700))})()`,
  );
  ok(
    'sort button shown on the right',
    await ev(`document.querySelector('.litegral-notes-sort').getClientRects().length===1`),
  );
  await ev(`(document.querySelector('.litegral-notes-sort').click(),1)`);
  await sleep(300);
  ok('its menu', await ev(`document.querySelectorAll('.menu .menu-item').length>=3`));
  await shot('fix-right');
  console.log(bad + ' failed');
});
