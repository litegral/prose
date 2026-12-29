const { run, sleep, fs } = require('./lib.cjs');
run('rest', 110000, async (a) => {
  const { ev, P, V, vault, shot } = a;
  const N = P + '.privateNotes';
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const long = Array.from({ length: 90 }, (_, i) => `Line ${i} of the page.`).join('\n\n');
  fs.writeFileSync(vault + 'One.md', `# One\n\n**Bold** start\n\n${long}\n\n## Far away\n\nneedle here\n`);
  fs.writeFileSync(vault + 'Two.md', '**Bold** first with [[One]]\n\nmore text\n');
  fs.writeFileSync(vault + 'Props.md', '---\nkind: test\n---\nBody text\n');
  fs.writeFileSync(vault + 'Empty.md', '');
  await sleep(5500); // no longer new
  // "text", "page", or whatever else has the keyboard
  const where = () => ev(`(()=>{const e=document.activeElement;return (e.classList.contains('cm-content')?'text':e.classList.contains('cm-scroller')?'page':e.tagName+'.'+e.className)+(${V}.contentEl.contains(e)?'':' elsewhere')})()`);
  const rests = async (n) => { const w = await where(); ok(n, w === 'page', w); };
  const writes = async (n) => { const w = await where(); ok(n, w === 'text', w); };
  const text = () => ev(`${V}.editor.getValue()`);
  const open = async (n, leaf = 'false', s = '{active:true}') => { await ev(`app.workspace.getLeaf(${leaf}).openFile(app.vault.getFileByPath('${n}.md'),${s}).then(()=>1)`); await sleep(350); };
  const key = async (k, code, mods = 0, repeat = false) => {
    const p = { key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, windowsVirtualKeyCode: code, modifiers: mods, autoRepeat: repeat };
    await a.c.send('Input.dispatchKeyEvent', { type: 'keyDown', ...p, ...(k === 'Enter' && { text: '\r' }) });
    await a.c.send('Input.dispatchKeyEvent', { type: 'keyUp', ...p });
    await sleep(200);
  };
  const click = async (x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await a.c.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); await sleep(400); };
  const mid = (find) => ev(`(()=>{const b=(${find}).getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()`);
  const card = (n) => mid(`[...document.querySelectorAll('.litegral-note-card')].find(e=>e.querySelector('.litegral-note-title').textContent.startsWith('${n}'))`);
  const cmd = async (id) => { await ev(`(app.commands.executeCommandById('${id}'),1)`); await sleep(500); };

  await open('Two');
  await rests('opens at rest');
  ok('looks finished, no Markdown showing', !(await ev(`${V}.contentEl.querySelector('.cm-line').innerText.includes('*')`)), await ev(`${V}.contentEl.querySelector('.cm-line').innerText`));
  await shot('rest');
  const before = await text();
  await a.c.send('Input.insertText', { text: 'oops' });
  await key('x', 88);
  await a.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, text: 'z' });
  await a.c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ' });
  await key('Backspace', 8); await key('Delete', 46);
  await sleep(200);
  ok('typing by accident changes nothing', (await text()) === before);
  await click(...(await card('One')));
  await rests('click in the note list');
  await key('PageDown', 34); await sleep(300);
  const top = await ev(`${V}.editor.cm.scrollDOM.scrollTop`);
  ok('page down scrolls', top > 100, top);
  await key('Enter', 13);
  await writes('Enter starts writing');
  ok('Enter adds no line', (await text()).startsWith('# One\n\n**Bold** start'));
  ok('cursor is on the screen', await ev(`(()=>{const c=${V}.editor.cm,r=c.coordsAtPos(c.state.selection.main.head),p=c.scrollDOM.getBoundingClientRect();return !!r&&r.top>=p.top&&r.bottom<=p.bottom&&c.scrollDOM.scrollTop>100})()`));
  const spot = await ev(`${V}.editor.getCursor().line`);
  await open('Two', `'tab'`);
  await rests('new tab');
  await click(...(await mid(`[...document.querySelectorAll('.mod-root .workspace-tab-header')].find(e=>e.innerText.trim()==='One')`)));
  await writes('back to the tab being written');
  ok('cursor kept', (await ev(`${V}.editor.getCursor().line`)) === spot);
  await click(...(await mid(`[...document.querySelectorAll('.mod-root .workspace-tab-header')].find(e=>e.innerText.trim()==='Two')`)));
  await rests('back to the tab only read');
  await key('Enter', 13, 0, true);
  await rests('Enter still held down');
  await click(...(await mid(`${V}.contentEl.querySelectorAll('.cm-line')[2]`)));
  await writes('click in the text');
  await open('One');
  await rests('another note in a tab being written');
  await cmd('app:go-back');
  ok('went back', (await ev(`${V}.file.basename`)) === 'Two');
  await rests('back in history');
  // dialogs
  await cmd('command-palette:open'); await key('Escape', 27); await sleep(400);
  await rests('a closed dialog');
  const kept = await text(); await a.c.send('Input.insertText', { text: 'oops' }); await sleep(200);
  ok('nor does typing after a dialog', (await text()) === kept);
  await open('One', `'tab'`); await cmd('workspace:close');
  await rests('closing a tab, and a dialog before');
  await cmd('switcher:open'); await a.c.send('Input.insertText', { text: 'Props' }); await sleep(400); await key('Enter', 13); await sleep(400);
  ok('switcher opened it', (await ev(`${V}.file.basename`)) === 'Props');
  await rests('quick switcher');
  await key('Enter', 13); await a.c.send('Input.insertText', { text: 'Hi ' }); await sleep(300);
  ok('writing with properties', /^---\nkind: test\n---\n[^]*Hi /.test(await text()), await text());
  // links and search
  await ev(`app.workspace.openLinkText('One#Far away','Two.md').then(()=>1)`); await sleep(600);
  await rests('link to a heading');
  ok('at the heading', await ev(`${V}.editor.cm.scrollDOM.scrollTop>300`));
  const at = await ev(`${V}.editor.getValue().indexOf('needle')`);
  await open('Two');
  await open('One', 'false', `{active:true,eState:{match:{content:app.vault.adapter.fs.readFileSync(app.vault.adapter.getFullPath('One.md'),'utf8'),matches:[[${at},${at + 6}]]}}}`); await sleep(400);
  await rests('search result');
  ok('at the match', await ev(`${V}.editor.cm.scrollDOM.scrollTop>300`));
  // select all, commands
  await open('Two'); await key('a', 65, 2);
  ok('Ctrl+A selects the note', (await ev(`${V}.editor.getSelection()===${V}.editor.getValue()`)));
  await open('One'); await open('Two'); await cmd('editor:focus');
  await writes('command to focus the editor');
  await open('One'); await open('Two'); await cmd('editor:toggle-bullet-list');
  await writes('a command that edits shows where');
  ok('and edits', (await text()).startsWith('- '));
  await cmd('editor:undo');
  await open('One'); fs.appendFileSync(vault + 'One.md', 'from elsewhere\n'); await sleep(1500);
  ok('change on disk shows up', (await text()).includes('from elsewhere'));
  await rests('a note changed on disk');
  // modes
  await open('One'); await cmd('markdown:toggle-preview'); await cmd('markdown:toggle-preview');
  await writes('from reading to editing');
  // new and blank
  await open('Empty');
  await writes('blank note');
  await ev(`(${P}.newNote({}),1)`); await sleep(900);
  await writes('new note');
  await a.c.send('Input.insertText', { text: 'Fresh' });
  ok('typed in its heading', (await text()) === '# Fresh', await text());
  await open('Two'); await ev(`app.workspace.openLinkText('Brand new','Two.md').then(()=>1)`); await sleep(900);
  await writes('note made from a link');
  // splits: the keys must not go to the other note
  await open('One'); await cmd('editor:focus'); await open('Two', `'split'`);
  await rests('beside a note being written');
  // private
  await ev(`(${N}.hello.supported=async()=>false,${N}.setUp(),1)`); await sleep(700);
  await ev(`(()=>{const f=document.querySelector('.litegral-lock-modal form');f.querySelectorAll('input[type=password]').forEach(i=>i.value='some password');f.requestSubmit()})()`); await sleep(900);
  await ev(`(async()=>{await ${N}.unlock('some password');await ${N}.lockNote(app.vault.getFileByPath('Two.md'));${N}.lockAll()})()`); await sleep(900);
  await open('One'); await open('Two'); await sleep(400);
  ok('locked note: in the password box', /^INPUT/.test(await where()), await where());
  await ev(`(()=>{const f=${V}.contentEl.querySelector('.litegral-lock form');f.querySelector('input[type=password]').value='some password';f.requestSubmit()})()`); await sleep(1300);
  ok('unlocked', (await text()).includes('more text'));
  await rests('a note just unlocked');
  // vim, off and on
  await ev(`(app.vault.setConfig('vimMode',true),1)`); await sleep(400); await open('One');
  await writes('Vim keys');
  await ev(`(app.vault.setConfig('vimMode',false),1)`); await sleep(400);
  await ev(`${P}.setOption('restingNotes',false)`); await open('Props');
  await writes('off: as Obsidian does it');
  await ev(`${P}.setOption('restingNotes',true)`); await sleep(300);
  await ev(`(app.workspace.setActiveLeaf(${V}.leaf,{focus:true}),1)`);
  await writes('on again: the cursor stays');
  await open('One');
  await rests('on again');
});
