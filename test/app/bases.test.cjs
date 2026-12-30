const { run, sleep, fs } = require('./lib.cjs');
run('bs', 90000, async (a) => {
  const { ev, P, V, vault, shot } = a;
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const until = async (x) => { for (let i = 0; i < 40; i++) { if (await ev(x)) return true; await sleep(100); } return false; };
  const ls = (d = '') => fs.readdirSync(vault + d);
  const read = (f) => fs.readFileSync(vault + f, 'utf8');
  const open = async (f) => { await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath(${JSON.stringify(f)})).then(()=>1)`); await sleep(500); };
  const type = async (text) => { for (const c of text) await a.c.send('Input.insertText', { text: c }); await sleep(200); };
  const key = async (k, code, text) => { for (const t of ['keyDown', 'keyUp']) await a.c.send('Input.dispatchKeyEvent', { type: t, key: k, code: k, windowsVirtualKeyCode: code, text: t === 'keyDown' ? text : undefined }); await sleep(200); };
  const cards = () => ev(`[...document.querySelectorAll('.litegral-note-card .litegral-note-title')].map(e=>e.innerText)`);
  const rows = () => ev(`[...document.querySelectorAll('.litegral-lists > *')].filter(e=>e.offsetParent).map(e=>e.innerText.trim())`);
  const look = async (key) => { await ev(`${P}.tagList.show(${JSON.stringify(key)}).then(()=>1)`); await sleep(400); };
  const head = () => ev(`document.querySelector('.litegral-list-title')?.innerText.trim()`);
  const cardClick = async (n) => { await ev(`([...document.querySelectorAll('.litegral-note-card')].find(e=>e.querySelector('.litegral-note-title').innerText.trim()===${JSON.stringify(n)}).click(),1)`); await sleep(900); };
  const title = () => ev(`(()=>{const e=${V}.inlineTitleEl;return e.getBoundingClientRect().height?e.innerText.trim():null})()`);
  const body = () => ev(`${V}.editor.focus(),${V}.editor.setCursor(${V}.editor.offsetToPos(${V}.editor.getValue().length)),1`);
  const menu = () => ev(`[...document.querySelectorAll('.menu .menu-item-title')].map(e=>e.innerText)`);
  const pick = (t) => ev(`([...document.querySelectorAll('.menu .menu-item')].find(e=>e.innerText.trim()===${JSON.stringify(t)})?.click(),1)`);
  const rightClick = async (n) => { await ev(`(()=>{const e=[...document.querySelectorAll('.litegral-note-card')].find(e=>e.querySelector('.litegral-note-title').innerText.trim()==='${n}'),r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.x+30,clientY:r.y+10}));return 1})()`); await sleep(250); };
  await ev(`(async()=>{${P}.privateNotes.hello.supported=async()=>false;await app.internalPlugins.plugins.bases.enable(true)})()`);
  ok('nothing without bases', !(await rows()).length);
  const book = (t, s) => `---\ntags:\n  - book\nauthor: Ana\nstatus: ${s}\n---\n${t}`;
  fs.writeFileSync(vault + 'Books.base', 'filters:\n  and:\n    - file.hasTag("book")\nviews:\n  - type: table\n    name: All\n    order:\n      - file.name\n      - author\n      - status\n');
  fs.writeFileSync(vault + 'Odd.base', 'filters:\n  and:\n    - file.mtime > now() - "7d"\nviews:\n  - type: table\n    name: New\n');
  fs.writeFileSync(vault + 'Dune.md', book('', 'read')); fs.writeFileSync(vault + 'Emma.md', book('Slow start, great end.\n', 'reading'));
  fs.writeFileSync(vault + 'Loose.md', 'Just a line of text\n'); fs.writeFileSync(vault + 'Meeting.md', '---\nwho: Sam\n---\n# Meeting\n\nText\n');
  ok('one row for all bases', await until(`!!document.querySelector('.litegral-lists [data-tag="is:bases"]')`), await rows()); await sleep(900);
  ok('not between the notes', (await rows()).filter((r) => r === 'Bases').length === 1 && !(await cards()).some((c) => ['Books', 'Odd'].includes(c)), [await rows(), await cards()]);
  await ev(`(document.querySelector('.litegral-lists [data-tag="is:bases"]').click(),1)`); await sleep(500);
  ok('lists only bases', (await cards()).sort().join() === 'Books,Odd' && (await head()) === 'Bases', [await cards(), await head()]);
  await cardClick('Books');
  ok('a card opens it, the list stays', (await ev(`${V}.getViewType()`)) === 'bases' && (await cards()).length === 2 && (await ev(`document.querySelector('.litegral-note-card.is-active')?.innerText`)).startsWith('Books'));
  await shot('base-open');

  // a note made in the base
  await ev(`(document.querySelector('.bases-toolbar-new-item-menu .text-icon-button, .bases-toolbar-new-item-menu button, .bases-toolbar-new-item-menu > *').click(),1)`);
  ok('asks for its name', await until(`!!document.querySelector('.bases-new-item-popover .inline-title')`)); await sleep(700);
  ok('the name has the cursor', await ev(`document.activeElement.classList.contains('inline-title')`), await ev(`document.activeElement.className`));
  await shot('base-new');
  await ev(`(getSelection().selectAllChildren(document.activeElement),1)`); await a.c.send('Input.insertText', { text: 'Walden' }); await key('Enter', 13, '\r'); await sleep(900);
  await type('A cabin by a pond.'); await sleep(2500);
  const made = await ev(`app.vault.getFiles().map(f=>f.path).find(p=>/Walden/.test(p))`);
  ok('named by the user, not by its first line', made === 'Walden.md' && /tags:\s+- book/.test(read(made)) && read(made).includes('A cabin by a pond.') && !read(made).includes('# '), [made, ls()]);

  ok('making one keeps the list', (await head()) === 'Bases', await head());
  await look(null);

  // its name is its title
  await open('Dune.md');
  ok('name at the top', (await title()) === 'Dune', await title()); await shot('base-note');
  const [t, h] = [await ev(`(()=>{const s=getComputedStyle(${V}.inlineTitleEl);return s.fontSize+s.fontWeight+${V}.inlineTitleEl.getBoundingClientRect().left})()`), null];
  await body(); await type('Worms and sand.'); await sleep(1200);
  ok('first line does not rename', ls().includes('Dune.md') && (await title()) === 'Dune', ls());
  await ev(`(${V}.editor.setValue(${V}.editor.getValue().replace('Worms and sand.','')),1)`); await body(); await type('# My thoughts'); await key('Enter', 13, '\r'); await sleep(1200);
  ok('a heading does not rename', ls().includes('Dune.md') && !ls().includes('My thoughts.md') && (await title()) === 'Dune', [ls(), await title()]);
  await ev(`(${V}.inlineTitleEl.focus(),getSelection().selectAllChildren(${V}.inlineTitleEl),1)`); await a.c.send('Input.insertText', { text: 'Dune Messiah' }); await key('Enter', 13, '\r'); await sleep(1200);
  ok('click the name to rename', ls().includes('Dune Messiah.md') && !ls().includes('Dune.md') && (await title()) === 'Dune Messiah', ls());
  // an unnamed row
  fs.writeFileSync(vault + 'Untitled.md', book('', 'new')); await until(`!!app.vault.getFileByPath('Untitled.md')`); await open('Untitled.md');
  await body(); await type('Some words here'); await key('Enter', 13, '\r'); await sleep(1200);
  ok('an unnamed one stays unnamed', ls().includes('Untitled.md') && (await title()) === 'Untitled', [ls(), await title()]);

  // other notes
  await open('Meeting.md'); ok('title in the text: shown once', (await title()) === null, await title());
  await ev(`(${V}.editor.focus(),${V}.editor.setCursor(3,9),1)`); await type(' two');
  ok('and once while it is typed', (await title()) === null, await title()); await key('ArrowDown', 40); await sleep(1200);
  ok('it still renames', ls().includes('Meeting two.md') && (await title()) === null, [ls(), await title()]);
  await open('Loose.md'); ok('no title in the text: the name', (await title()) === 'Loose', await title());
  await open('Weekly review.md'); ok('normal note: none', (await title()) === null);
  await ev(`${P}.newNote().then(()=>1)`); await sleep(800); ok('new note: none', (await title()) === null && (await ev(`${V}.getViewData()`)) === '# ', await title());

  // hiding
  await open('Weekly review.md');
  ok('listed at first', (await cards()).includes('Emma'), await cards());
  await look('is:bases'); await rightClick('Odd'); ok('unclear filter: not offered', (await menu()).length > 2 && !(await menu()).some((m) => /its notes/.test(m)), await menu()); await key('Escape', 27);
  await rightClick('Books'); ok('menu', (await menu()).includes('Hide its notes from the list') && (await menu()).filter((m) => m === 'Rename').length === 1, await menu()); await shot('base-menu');
  await pick('Hide its notes from the list'); await sleep(900);
  const eyes = () => ev(`[...document.querySelectorAll('.litegral-base-hides')].filter(e=>e.offsetParent).length`);
  ok('marked on its card', (await eyes()) === 1, await eyes()); await shot('base-list');
  await ev(`(app.changeTheme('moonstone'),1)`); await sleep(300); await shot('base-list-light'); await open('Emma.md'); await shot('base-note-light'); await ev(`(app.changeTheme('obsidian'),1)`); await open('Weekly review.md'); await look(null);
  let now = await cards();
  ok('hidden', !['Emma', 'Walden', 'Dune Messiah'].some((c) => now.includes(c)) && now.includes('Loose') && now.includes('Weekly review'), now); await shot('base-hidden');
  ok('remembered', JSON.parse(read('.obsidian/plugins/prose-by-litegral/data.json')).hiddenBases.join() === 'Books.base');
  await ev(`(${P}.tagList.select('book'),1)`); await sleep(400); ok('its tag still shows them', (await cards()).includes('Emma'), await cards()); await ev(`(${P}.tagList.select(null),1)`); await sleep(400);
  await open('Emma.md'); ok('opening one does not bring it back', !(await cards()).includes('Emma'));
  await open('Loose.md'); await body(); await type('and #book '); await sleep(1500); ok('stays while it is written', (await cards()).some((c) => /^(Loose|Just)/.test(c)), await cards());
  await open('Weekly review.md'); await sleep(500); now = await cards(); ok('then goes', !now.some((c) => /^(Loose|Just)/.test(c)), now);
  await ev(`app.fileManager.renameFile(app.vault.getFileByPath('Books.base'),'Library.base').then(()=>1)`); await sleep(700);
  ok('survives a rename', !(await cards()).includes('Emma'), await cards());
  await look('is:bases'); ok('and is still marked', (await cards()).includes('Library') && (await eyes()) === 1, await cards());
  await rightClick('Library'); await pick('Show its notes in the list'); await sleep(700);
  ok('no mark', (await eyes()) === 0);
  await ev(`${P}.newNote().then(()=>1)`); await sleep(900); ok('a new note goes back to all notes', (await head()) === 'Notes', await head()); ok('and back', (await cards()).includes('Emma'));
  // Obsidian set to show properties as text
  await ev(`(app.vault.setConfig('propertiesInDocument','source'),1)`); await open('Emma.md'); await sleep(400);
  const text = () => ev(`document.querySelector('.workspace-leaf.mod-active .cm-content').innerText.includes('author: Ana')`);
  ok('properties as text: also behind the button', !(await text()) && (await ev(`!!document.querySelector('.workspace-leaf.mod-active .litegral-properties-button').getBoundingClientRect().width`)));
  await ev(`${P}.setOption('quietProperties',false)`); await sleep(400); ok('off: as text again', await text());
  // off
  await ev(`${P}.setOption('smartLists',false)`); await sleep(500);
  ok('off: in the list', !(await rows()).length && (await cards()).includes('Library'), await cards());
  await ev(`${P}.setOption('titles',false)`); await sleep(400); ok('titles off: as Obsidian is set', (await title()) === null, await title());
});
