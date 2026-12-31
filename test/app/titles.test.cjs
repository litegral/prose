const { run, sleep, fs } = require('./lib.cjs');
run('ti', 110000, async (a) => {
  const { ev, r, P, V, vault, shot } = a;
  const N = P + '.privateNotes';
  let bad = 0;
  const ok = (n, v, x = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  };
  const key = async (k, vk, text) => {
    await a.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: vk, text });
    await a.c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: vk });
    await sleep(50);
  };
  const back = () => key('Backspace', 8);
  const type = async (t) => {
    for (const ch of t) {
      if (ch === '\n') await key('Enter', 13, '\r');
      else await a.c.send('Input.insertText', { text: ch });
    }
    await sleep(150);
  };
  const name = () => ev(`${V}.file.basename`);
  const open = async (f) => {
    await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('${f}')).then(()=>1)`);
    await sleep(500);
    await ev(`(${V}.editor.focus(),1)`);
  };
  const fresh = async () => {
    await ev(`${P}.newNote()`);
    await sleep(700);
  };
  const cards = () =>
    ev(
      `[...document.querySelectorAll('.litegral-note-card')].map(c=>[c.querySelector('.litegral-note-title').textContent,c.querySelector('.litegral-note-body').textContent])`,
    );
  const card = async (t) => (await cards()).find((c) => c[0].startsWith(t));
  const cur = (l, c) => ev(`(${V}.editor.setCursor(${l},${c}),1)`);
  await fresh();
  await type('Plain heading\nbody');
  await sleep(600);
  ok('H1 names as before', (await name()) === 'Plain heading', await name());
  const L = "I keep thinking about how mornings feel different when I don't touch my phone until after coffee";
  await fresh();
  await back();
  await type(L);
  await sleep(200);
  ok('card shows it while typing', (await card('I keep'))?.[0] === L, await cards());
  await type('\nSecond line here.');
  await sleep(2600);
  ok(
    'paragraph names, cut at a word',
    (await name()) === 'I keep thinking about how mornings feel different when I',
    await name(),
  );
  let c = await card('I keep');
  ok('card: whole line, body is the rest', c?.[0] === L && c?.[1] === 'Second line here.', c);
  ok('text untouched', (await ev(`${V}.editor.getValue()`)) === L + '\nSecond line here.');
  await shot('para-title', { x: 0, y: 0, width: 1024, height: 330 });
  await cur(0, 0);
  await type('Well, ');
  await cur(1, 2);
  await sleep(600);
  ok('name follows edits', (await name()).startsWith('Well, I keep thinking'), await name());
  await ev(`(${V}.editor.setLine(0,''),1)`);
  await cur(0, 0);
  await type('Fresh start');
  await cur(1, 2);
  await sleep(600);
  ok('follows after clearing the line', (await name()) === 'Fresh start', await name());
  await cur(0, 0);
  await type('# ');
  await cur(1, 2);
  await sleep(600);
  ok('to H1, same name', (await name()) === 'Fresh start', await name());
  await cur(0, 3);
  await ev(`(${V}.contentEl.querySelector('.litegral-heading-level').click(),1)`);
  await sleep(250);
  await ev(`([...document.querySelectorAll('.menu .menu-item')].find(e=>e.innerText.trim()==='Paragraph').click(),1)`);
  await cur(1, 2);
  await sleep(500);
  ok('H1 to paragraph keeps the name', (await name()) === 'Fresh start');
  await fresh();
  await back();
  await type('- [ ] Call **Sam** about [[Weekly review|the review]]');
  // Enter would pick a link while Obsidian's list of them is still open.
  for (let i = 0; i < 40 && (await ev(`!!document.querySelector('.suggestion-container')`)); i++) await sleep(50);
  await type('\nx');
  const typedAt = Date.now();
  while ((await name()) !== 'Call Sam about the review' && Date.now() - typedAt < 5000) await sleep(100);
  r('renamed after ms', Date.now() - typedAt);
  ok('Markdown left out', (await name()) === 'Call Sam about the review', await name());
  await fresh();
  await back();
  await type('Fresh start\nother');
  await sleep(800);
  ok('same name gets a number', (await name()) === 'Fresh start 2', await name());
  await sleep(2000);
  const two = (await cards())
    .filter((x) => x[0].startsWith('Fresh start'))
    .map((x) => x[0])
    .sort();
  ok('cards tell them apart', two.join() === 'Fresh start,Fresh start 2', two);
  await fresh();
  await back();
  const u = await name();
  await open('Weekly review.md');
  await sleep(2500);
  ok('blank paragraph note still goes away', !fs.existsSync(vault + u + '.md'), u);
  // skipped first lines
  const mk = async (n, t) => {
    fs.writeFileSync(vault + n, t);
    await sleep(500);
  };
  await mk('Untitled 71.md', '![[a.png]]\n#todo #x\n```\ncode\n```\n| a |\n| - |\n\nReal words\nz\n');
  await open('Untitled 71.md');
  await cur(8, 10);
  await type(' here');
  await cur(9, 0);
  await sleep(700);
  ok('skips image, tags, code, table', (await name()) === 'Real words here', await name());
  // must not rename
  await mk('My own name.md', 'Some opening sentence.\n\nmore\n');
  await open('My own name.md');
  await cur(0, 4);
  await type('X');
  await cur(2, 1);
  await sleep(700);
  ok('own name is safe', (await name()) === 'My own name', await name());
  c = await card('My own name');
  ok('its card keeps name and full body', c?.[1].startsWith('Some'), c);
  await mk('Old one.md', 'Text only\n');
  await open('Old one.md');
  await sleep(700);
  await open('Weekly review.md');
  await sleep(400);
  ok('opening never renames', fs.existsSync(vault + 'Old one.md'));
  await open('Fresh start.md');
  r(
    'before by hand',
    await ev(
      `[${V}.file.path,window.RL=[],app.vault.on('rename',(f,o)=>RL.push([o,f.path,Date.now()%100000]))&&1,${V}.getViewData().slice(0,40)]`,
    ),
  );
  await ev(`app.fileManager.renameFile(${V}.file,'Chosen.md').then(()=>1)`);
  await sleep(400);
  await cur(0, 3);
  await type('Q');
  await cur(1, 2);
  await sleep(700);
  r('renames', await ev(`[RL,${V}.file.path,${V}.getViewData().slice(0,40)]`));
  ok('renamed by hand: stays', (await name()) === 'Chosen', await name());
  await mk('README.md', 'Fresh words\nb\n');
  await open('README.md');
  await cur(0, 3);
  await type('Q');
  await cur(1, 1);
  await sleep(500);
  ok('README stays', (await name()) === 'README');
  // private
  await ev(`(${N}.hello.supported=async()=>false,${N}.setUp(),1)`);
  await sleep(600);
  await ev(
    `(()=>{const f=document.querySelector('.litegral-lock-modal form');f.querySelectorAll('input[type=password]').forEach(i=>i.value='some password');f.requestSubmit()})()`,
  );
  await sleep(1000);
  await ev(`${N}.unlock('some password')`).catch(() => {});
  await ev(`${N}.createNote()`);
  await sleep(1200);
  const pn = await name();
  await back();
  await type('Secret sentence number one\nmore');
  await sleep(2600);
  ok(
    'private: a sentence never names the file',
    (await name()) === pn && !fs.readdirSync(vault).some((f) => f.includes('Secret')),
    await name(),
  );
  ok('private card shows no title from it', !(await cards()).some((x) => x[0].includes('Secret')));
  await cur(0, 0);
  await type('# ');
  await cur(1, 1);
  await sleep(900);
  ok('private: a heading does', (await name()) === 'Secret sentence number one', await name());
  await ev(`(${N}.lockAll(),1)`);
  await sleep(700);
  ok('locked card fine', !!(await card('Secret sentence')));
  await ev(`${N}.unlock('some password')`).catch(() => {});
  await ev(`${N}.reveal(${V})`);
  await sleep(600);
  await ev(`(${V}.editor.focus(),${V}.editor.setSelection({line:0,ch:2},{line:0,ch:${V}.editor.getLine(0).length}),1)`);
  await back();
  await sleep(200);
  await open('Other.md');
  await sleep(900);
  ok('private: a cleared heading leaves no name behind', !fs.readdirSync(vault).some((f) => f.includes('Secret')), fs.readdirSync(vault));
  // cleared again
  await ev(`(${P}.newNote({}),1)`);
  await sleep(1000);
  await type('Hello');
  await type('\n');
  await sleep(800);
  ok('named', (await name()) === 'Hello', await name());
  for (let i = 0; i < 6; i++) await back();
  await sleep(300);
  ok('cleared title: card says Untitled', !!(await card('Untitled')) && !(await card('Hello')), await cards());
  await type('Hello again');
  await type('\n');
  await sleep(800);
  ok('typed another', (await name()) === 'Hello again', await name());
  for (let i = 0; i < 12; i++) await back();
  await open('Other.md');
  await sleep(1000);
  ok('cleared title: so does the file', !fs.readdirSync(vault).some((f) => f.startsWith('Hello')) && !!(await card('Untitled')), fs.readdirSync(vault));
  await mk('Kept.md', '---\nk: 1\n---\n# Kept\n');
  await open('Kept.md');
  await ev(`(${V}.editor.replaceRange('',{line:2,ch:0},{line:2,ch:3},'+delete'),1)`);
  await sleep(300);
  await open('Other.md');
  await sleep(900);
  ok('broken properties do not take the name', fs.readdirSync(vault).includes('Kept.md'), fs.readdirSync(vault));
  // A row of a base opens with its title once, also while the note is still loading.
  await mk('Row.md', '---\nk: 1\n---\n# Row\n\nText\n');
  await mk('Rows.base', 'views:\n  - type: table\n    name: Table\n');
  // On a busy computer Obsidian says that the layout changed before the note is read, and not again after.
  await ev(`(()=>{const w=app.workspace,o=w.trigger;w.trigger=function(n,...a){if(n!=='layout-change')return o.call(this,n,...a)};window.quick=()=>{delete w.trigger};return 1})()`);
  await ev(`app.workspace.getMostRecentLeaf(app.workspace.rootSplit).openFile(app.vault.getFileByPath('Rows.base')).then(()=>1)`);
  await sleep(700);
  await ev(`(app.workspace.getMostRecentLeaf(app.workspace.rootSplit).openFile(app.vault.getFileByPath('Row.md')),1)`);
  await sleep(1200);
  ok('title once', await ev(`[...${V}.contentEl.querySelectorAll('.inline-title')].every(e=>!e.offsetHeight)`));
  await ev(`(quick(),1)`);
  // off, sort, inline title
  await ev(`${P}.setOption('titles',false)`);
  await sleep(300);
  await mk('Untitled 88.md', 'hello\nb\n');
  await open('Untitled 88.md');
  await cur(0, 5);
  await type(' words');
  await cur(1, 0);
  await sleep(700);
  ok('off: no renaming', (await name()) === 'Untitled 88', await name());
  await ev(`${P}.setOption('titles',true)`);
  console.log(bad + ' failed');
});
