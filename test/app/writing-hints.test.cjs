const { run, sleep, fs } = require('./lib.cjs');
run('wh', 80000, async ({ ev, P, V, c, vault, shot }) => {
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  // The hint that can be seen, and how visible it is.
  const seen = () => ev(`(()=>{const e=${V}.contentEl.querySelectorAll('.litegral-hint');if(!e.length)return null;if(e.length>1)return 'many';for(const p of ['::before','::after']){const s=getComputedStyle(e[0],p);if(s.content!=='none')return [s.content.slice(1,-1),+s.opacity]}return 'hidden'})()`);
  const is = async (n, text) => { const s = await seen(); ok(n, text === null ? s === null : s?.[0] === text && s[1] > 0.9, s); };
  const type = async (t) => { await c.send('Input.insertText', { text: t }); await sleep(120); };
  const key = async (k, n) => { for (const t of ['keyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type: t, key: k, code: k, windowsVirtualKeyCode: n, ...(t === 'keyDown' && k === 'Enter' && { text: '\r' }) }); await sleep(100); };
  const open = async (n, t) => { fs.writeFileSync(vault + n + '.md', t); await sleep(600); await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('${n}.md'),{active:true}).then(()=>1)`); await sleep(400); };
  const at = async (l, ch = 0) => { await ev(`(${V}.editor.focus(),${V}.editor.setCursor(${l},${ch}),1)`); await sleep(100); };
  const START = 'Start writing, or press / for more', KEEP = 'Keep writing, or press / for more';

  await ev(`(${P}.newNote({}),1)`); await sleep(1200);
  await is('new note: title', 'Title');
  // The hint starts where the cursor is.
  ok('at the cursor', await ev(`(()=>{const v=${V}.editor.cm,l=v.contentDOM.querySelector('.litegral-hint').getBoundingClientRect(),r=v.coordsAtPos(v.state.selection.main.head);return Math.abs(r.left-l.left)<12})()`));
  await shot('title');
  await type('My idea'); await is('gone once typing', null);
  await key('Enter', 13); await sleep(400);
  await is('body: at once', START);
  await shot('body');
  ok('not part of the text', (await ev(`${V}.editor.getValue()`)) === '# My idea\n', await ev(`${V}.editor.getValue()`));
  await type('/'); await sleep(400);
  ok('gives way to the menu', (await seen()) === null && (await ev(`!!document.querySelector('.litegral-slash')`)));
  await key('Escape', 27); await key('Backspace', 8); await sleep(400);
  await is('back when emptied', START);
  await type('First line'); await key('Enter', 13); await key('Enter', 13); await sleep(150);
  const early = await seen();
  ok('not while writing', early?.[1] < 0.05, early);
  await sleep(1700);
  await is('after a pause', KEEP);
  await shot('pause');
  await open('Rest', '# Rest\n\none\n\ntwo\n\n```js\n\n\nx\n```\n\n$$\n\n\n$$\n\n- a\n\n\n');
  await is('not in a note at rest', null);
  await at(3); await sleep(1500); await is('not between paragraphs', null);
  await at(7); await sleep(1500); await is('not in code', null);
  await at(13); await sleep(1500); await is('not in math', null);
  await at(18); await sleep(1600); await is('at the end', KEEP);
  await ev(`(${V}.editor.setSelection({line:0,ch:2},{line:4,ch:0}),1)`); await sleep(200); await is('not with a selection', null);
  await open('Props', '---\na: 1\n\n---\n# \n\n#tag\n');
  await ev(`(app.commands.executeCommandById('editor:toggle-source'),1)`); await sleep(500);
  await at(2); await sleep(300);
  ok('cursor is in the properties', (await ev(`${V}.editor.getCursor().line`)) === 2);
  await is('not in properties', null);
  await at(4, 2); await sleep(400); await is('title in source mode', 'Title');
  await ev(`(app.commands.executeCommandById('editor:toggle-source'),1)`); await sleep(500);
  await at(4, 2); await sleep(400); await is('title under properties', 'Title');
  await at(5); await sleep(400);
  ok('nothing right above the tags of an empty note', [null, START].includes((await seen())?.[0] ?? null), await seen());
  // options
  await ev(`${P}.setOption('quietHeadings',false)`); await at(4, 2); await sleep(400);
  await is('title with the # in view', 'Title');
  ok('beside the #, not over it', await ev(`(()=>{const e=${V}.contentEl.querySelector('.litegral-hint');return getComputedStyle(e,'::before').content==='none'})()`));
  await shot('raw');
  await ev(`${P}.setOption('quietHeadings',true)`);
  await ev(`${P}.setOption('hintsAlways',true)`);
  await open('Always', '# Always\n\none\n\ntwo\n\n```js\n\n```\n');
  await at(3); await sleep(350); await is('always: at once, also between paragraphs', KEEP);
  await at(7); await sleep(350); await is('always: still not in code', null);
  await ev(`${P}.setOption('hintsAlways',false)`);
  await ev(`${P}.setOption('slashMenu',false)`); await open('Blank', '');
  await sleep(300); await is('no / without the menu', 'Start writing');
  await ev(`${P}.setOption('slashMenu',true)`);
  // Bold is on, with nothing typed yet. Obsidian shows its ** without adding them to the note.
  const pressed = async (k, n) => { for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: k, code: 'Key' + k.toUpperCase(), windowsVirtualKeyCode: n, modifiers: 2 }); await sleep(300); };
  const over = () => ev(`(()=>{const e=${V}.contentEl.querySelector('.litegral-hint');return [!!${V}.contentEl.querySelector('.cm-pending-formatting'),!!e&&['::before','::after'].some(p=>{const s=getComputedStyle(e,p);return s.content!=='none'&&s.display!=='none'})].join()})()`);
  for (const [name, text, line, ch] of [['Bold title', '# ', 0, 2], ['Bold line', '# Bold line\n\n', 2, 0]]) {
    await open(name, text); await at(line, ch); await sleep(400);
    ok(name + ': the hint is there', (await over()) === 'false,true', await over());
    for (const [k, n] of [['b', 66], ['i', 73]]) {
      await pressed(k, n); ok(`${name}: gone with ctrl+${k}`, (await over()) === 'true,false', await over());
      await pressed(k, n); await sleep(200); ok(`${name}: back when it is off again`, (await over()) === 'false,true', await over());
    }
  }
  await ev(`${P}.setOption('writingHints',false)`); await sleep(300); await is('off', null);
});
