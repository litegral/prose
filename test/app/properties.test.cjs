const { run, sleep, fs } = require('./lib.cjs');
run('pr', 80000, async (a) => {
  const { ev, P, V, vault, shot } = a;
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const read = (f) => fs.readFileSync(vault + f, 'utf8');
  const open = async (f) => { await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath(${JSON.stringify(f)})).then(()=>1)`); await sleep(500); };
  const seen = (s) => ev(`!!document.querySelector('.workspace-leaf.mod-active ${s}')?.getBoundingClientRect().width`);
  const button = '.litegral-properties-button', panel = '.litegral-properties', block = '.markdown-source-view .metadata-container';
  const key = async (k, code, text) => { for (const t of ['keyDown', 'keyUp']) await a.c.send('Input.dispatchKeyEvent', { type: t, key: k, code: k, windowsVirtualKeyCode: code, text: t === 'keyDown' ? text : undefined }); await sleep(200); };
  const click = async (s) => { const [x, y] = await ev(`(()=>{const r=document.querySelector('.workspace-leaf.mod-active ${s}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); for (const type of ['mousePressed', 'mouseReleased']) await a.c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(300); };
  await ev(`(async()=>{${P}.privateNotes.hello.supported=async()=>false;await app.vault.create('Book.md','---\\nauthor: Ana\\ntags:\\n  - reading\\n  - sea\\nrating: 4\\ndone: true\\nfinished: 2026-11-02\\n---\\n# Book\\n\\nSome text.\\n');await app.vault.create('Broken.md','---\\na: [\\n---\\n# Broken\\n');await app.vault.create('Plain.md','# Plain\\n\\nText\\n')})()`);
  await sleep(700);
  await open('Plain.md'); ok('no button without properties', !(await seen(button)));
  await open('Book.md');
  ok('button, no block', (await seen(button)) && !(await seen(block)));
  ok('one button', (await ev(`${V}.contentEl.querySelectorAll('${button}').length`)) === 1);
  await shot('prop-closed');
  ok('starts as high as any note', (await ev(`getComputedStyle(document.querySelector('.workspace-leaf.mod-active .cm-line.HyperMD-header')).paddingTop`)) === '0px');
  await click(button);
  ok('panel', (await seen(panel)) && (await ev(`[...document.querySelectorAll('${panel} .metadata-property')].filter(e=>e.getBoundingClientRect().height).length`)) === 5);
  await shot('prop-open');
  await ev(`(document.body.classList.replace('theme-dark','theme-light'),1)`); await sleep(250); await shot('prop-open-light'); await ev(`(document.body.classList.replace('theme-light','theme-dark'),1)`);
  // editing
  await click(`${panel} [data-property-key="author"] .metadata-input-longtext`);
  await key('End', 35); await a.c.send('Input.insertText', { text: ' Lee' }); await sleep(200);
  ok('still open while typing', await seen(panel));
  await key('Escape', 27); if (await seen(panel)) await key('Escape', 27);
  await sleep(2600);
  ok('Escape closes', !(await seen(panel)) && (await seen(button)));
  ok('saved', /author: Ana Lee/.test(read('Book.md')) && read('Book.md').includes('Some text.'), read('Book.md'));
  await click(button); await click('.cm-content');
  ok('a click in the note closes it', !(await seen(panel)));
  await click(button); await click(button); ok('the button closes it', !(await seen(panel)));
  await click(button); await open('Plain.md'); ok('goes with its note', !(await seen(panel)) && !(await seen(button)));
  await open('Book.md');
  // All at once
  const remove = '.litegral-properties-remove';
  const fm = async () => { await sleep(2600); return read('Many.md'); };
  const had = '---\nauthor: Ana\nrating: 4\n---\n';
  await ev(`app.vault.create('Many.md',${JSON.stringify(had + '# Many\n\nSome text.\n')}).then(()=>1)`); await sleep(500);
  await open('Many.md'); await click(button);
  ok('remove all is beside add property', await ev(`(()=>{const [a,b]=['.metadata-add-button','${remove}'].map(s=>document.querySelector('${panel} '+s).getBoundingClientRect());return Math.abs(a.top-b.top)<2&&b.left>a.right&&b.bottom<=document.querySelector('${panel}').getBoundingClientRect().bottom})()`), await ev(`['.metadata-add-button','${remove}'].map(s=>document.querySelector('${panel} '+s).getBoundingClientRect()).map(r=>[r.left,r.right,r.top,r.bottom])`));
  await shot('prop-remove');
  await click(remove);
  ok('closed, and no button', !(await seen(panel)) && !(await seen(button)));
  ok('only the text is left', (await fm()).trimStart() === '# Many\n\nSome text.\n', read('Many.md'));
  await ev(`(document.querySelector('.litegral-notice-undo').click(),1)`);
  ok('undo brings them back', (await fm()) === had + '# Many\n\nSome text.\n' && (await seen(button)), read('Many.md'));
  await ev(`${V}.leaf.setViewState({type:'markdown',state:{...${V}.getState(),mode:'preview',source:false}}).then(()=>1)`); await sleep(500);
  await click(button); await click(remove);
  ok('reading view too', (await fm()).trimStart() === '# Many\n\nSome text.\n', read('Many.md'));
  await ev(`${V}.leaf.setViewState({type:'markdown',state:{...${V}.getState(),mode:'source',source:false}}).then(()=>1)`); await sleep(500);
  await ev(`(document.querySelectorAll('.notice').forEach(e=>e.remove()),1)`); // they lie over the button
  await open('Book.md');
  // reading, source
  const mode = async (m, source) => { await ev(`${V}.leaf.setViewState({type:'markdown',state:{...${V}.getState(),mode:'${m}',source:${source}}}).then(()=>1)`); await sleep(500); };
  await click(button); await mode('preview', false);
  ok('reading: closed, no block', !(await seen(panel)) && (await seen(button)) && !(await seen('.markdown-reading-view .metadata-container')));
  await click(button); ok('reading: panel', await seen(`${panel} .metadata-property`));
  await mode('source', true); ok('source: text only', !(await seen(button)) && !(await seen(panel)), await ev(`[${V}.getMode(),${V}.editMode.sourceMode,${V}.getState(),document.querySelector('.workspace-leaf.mod-active ${button}').style.display,!!document.querySelector('.litegral-properties')]`));
  await mode('source', false); ok('back', await seen(button));
  // first property
  await open('Plain.md'); await ev(`(${V}.editor.focus(),app.commands.executeCommandById('markdown:add-metadata-property'),1)`); await sleep(600);
  ok('adding one opens it, ready to type', (await seen(panel)) && (await ev(`document.activeElement.matches('${panel} .metadata-property-key-input')`)), await ev(`document.activeElement.className`));
  await a.c.send('Input.insertText', { text: 'mood' }); await key('Enter', 13, '\r'); await a.c.send('Input.insertText', { text: 'calm' }); await sleep(200); await shot('prop-first');
  await click('.cm-content'); await sleep(2600);
  ok('first property saved', /^---\nmood: calm\n---\n# Plain/.test(read('Plain.md')) && (await seen(button)), read('Plain.md'));
  await ev(`(${V}.editor.focus(),${V}.editor.setCursor(${V}.editor.offsetToPos(${V}.editor.getValue().indexOf('# Plain'))),1)`); await key('ArrowUp', 38);
  ok('arrow up stays in the note', await ev(`document.activeElement.classList.contains('cm-content')`), await ev(`document.activeElement.className`));
  await open('Broken.md'); { const text = await ev(`document.querySelector('.workspace-leaf.mod-active .cm-content').innerText`); ok('unreadable ones stay in sight', !(await seen(button)) && text.includes('a: ['), text); }
  // private
  await open('Book.md'); await ev(`(${P}.privateNotes.lockNote(${V}.file),1)`); await sleep(500);
  await ev(`(()=>{const f=document.querySelector('.litegral-lock-modal form');f.querySelectorAll('input[type=password]').forEach(i=>i.value='some password');f.requestSubmit()})()`); await sleep(2000);
  if (!(await ev(`!!document.querySelector('.workspace-leaf.mod-active .litegral-lock-now')`))) { await ev(`(()=>{const f=document.querySelector('.workspace-leaf.mod-active .litegral-lock form');f.querySelector('input[type=password]').value='some password';f.requestSubmit()})()`); await sleep(1500); }
  const [l, i] = await ev(`['.litegral-lock-now','${button}'].map(s=>document.querySelector('.workspace-leaf.mod-active '+s).getBoundingClientRect()).map(r=>[r.left,r.right,r.top])`);
  ok('beside the lock', i[1] <= l[0] + 1 && i[1] > l[0] - 12 && i[2] === l[2], [l, i]);
  await click(button); await shot('prop-private');
  ok('private: panel', await seen(`${panel} .metadata-property`));
  await click(remove); await sleep(2600);
  ok('private: removed, and the file stays encrypted', !(await ev(`${V}.getViewData()`)).startsWith('---') && !read('Book.md').includes('Some text'), read('Book.md').slice(0, 80));
  await ev(`([...document.querySelectorAll('.litegral-notice-undo')].at(-1).click(),1)`); await sleep(2600);
  ok('private: back, still encrypted', (await ev(`${V}.getViewData()`)).startsWith('---') && !read('Book.md').includes('Some text') && !read('Book.md').includes('Ana'), read('Book.md').slice(0, 80));
  await ev(`${P}.privateNotes.lockAll().then(()=>1)`); await sleep(500);
  ok('locked: nothing left', !(await seen(button)) && !(await seen(panel)) && !(await ev(`document.body.innerHTML.includes('Ana Lee')`)));
  // off
  await open('Plain.md'); await ev(`${P}.setOption('quietProperties',false)`); await sleep(400);
  ok('off: Obsidian\'s own', !(await seen(button)) && (await seen(block)));
});
