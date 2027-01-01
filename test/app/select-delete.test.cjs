// Deleting a selection takes the hidden # of a heading along, unless only the heading's words are selected.
const { run, sleep } = require('./lib.cjs');
run('sd', 80000, async ({ ev, c, shot }) => {
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const E = 'app.workspace.activeEditor.editor';
  const key = async (k, code, vk, modifiers = 0, commands) => { for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers, ...(commands && type === 'rawKeyDown' ? { commands } : {}) }); await sleep(150); };
  const all = () => key('a', 'KeyA', 65, 2, ['selectAll']);
  const press = (k, modifiers = 0) => key(k, k, { Backspace: 8, Delete: 46, Home: 36, End: 35, ArrowDown: 40, ArrowUp: 38 }[k], modifiers);
  const text = () => ev(`${E}.getValue()`);
  let i = 0;
  const open = async (content, line = 0, ch = 99) => {
    await ev(`app.vault.create('D${++i}.md',${JSON.stringify(content)}).then(f=>app.workspace.getLeaf().openFile(f)).then(()=>{${E}.focus();${E}.setCursor(${line},Math.min(${ch},${E}.getLine(${line}).length));return 1})`); await sleep(500);
  };
  for (const [name, content, line, left] of [['only a title', '# Title 1', 0, ''], ['title and text', '# Title 2\n\nText\n', 2, ''], ['only an H2', '## Title 3', 0, ''],
    ['title with properties', '---\na: 1\n---\n# Title 4', 3, '---\na: 1\n---\n'], ['blank line at the end', '# Title 5\n', 0, '']]) {
    for (const k of ['Backspace', 'Delete']) {
      await open(content.replace(/Title \d/, '$& ' + k), line); await all(); await press(k); await sleep(700);
      ok(`select all and ${k}: ${name}`, (await text()) === left, await text());
    }
  }
  await shot('empty');
  ok('no heading mark is left', !(await ev(`document.querySelector('.mod-root .mod-active .litegral-heading-pill')`)));
  await key('z', 'KeyZ', 90, 2); await sleep(200);
  ok('undo brings it back', /^# Title 5/.test(await text()), await text());

  // A note named after its title: its name must not take the title's place on the page.
  const name = () => ev(`(()=>{const e=document.querySelector('.mod-root .mod-active .inline-title');return e&&e.offsetParent&&getComputedStyle(e).display!=='none'?e.textContent:''})()`);
  for (const [file, content] of [['Lake walk', '# Lake walk\n\nText'], ['Only title', '# Only title'], ['Plain first', 'Plain first\n\nText']]) {
    await ev(`app.vault.create('${file}.md',${JSON.stringify(content)}).then(f=>app.workspace.getLeaf().openFile(f)).then(()=>{${E}.focus();return 1})`); await sleep(600);
    await all(); await press('Delete'); await sleep(300);
    ok(`the page is empty: ${file}`, (await text()) === '' && (await name()) === '', [await text(), await name()]);
    await sleep(2500); // saved meanwhile
    ok(`and stays empty: ${file}`, (await name()) === '', await name());
  }
  await shot('cleared');
  await key('z', 'KeyZ', 90, 2); await sleep(300);
  ok('undo brings the text back, once', (await text()).startsWith('Plain first') && (await name()) === '', [await text(), await name()]);
  await all(); await press('Delete');
  await c.send('Input.insertText', { text: 'New start' }); await sleep(300);
  ok('a new first line is the title', (await name()) === '', await name());
  await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('D1.md'))`); await sleep(900);
  ok('and names the file', await ev(`!!app.vault.getFileByPath('New start.md')&&!app.vault.getFileByPath('Plain first.md')`));
  await open('# Drag title\n\nSome text here'); // with the mouse, from the start of the title
  const at = (line, ch) => ev(`(()=>{const r=${E}.cm.coordsAtPos(${E}.posToOffset({line:${line},ch:${ch}}));return [r.left+1,(r.top+r.bottom)/2]})()`);
  const drag = async (from, to) => {
    const mouse = (type, [x, y], buttons) => c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
    await mouse('mousePressed', from, 1); await sleep(50);
    await mouse('mouseMoved', [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], 1); await mouse('mouseMoved', to, 1); await sleep(50);
    await mouse('mouseReleased', to, 0); await sleep(150);
  };
  await drag(await at(0, 2), await at(2, 14));
  ok('dragging over all selects the whole heading', (await ev(`${E}.getSelection()`)) === '# Drag title\n\nSome text here', await ev(`${E}.getSelection()`));
  await press('Delete');
  ok('and deletes it', (await text()) === '', await text());
  await open('# Up title\n\nSome text here');
  await drag(await at(2, 14), await at(0, 2)); await press('Backspace');
  ok('dragging upward too', (await text()) === '', await text());

  await open('# Keep me\n\nText');
  await drag(await at(0, 2), await at(0, 9)); await press('Delete');
  ok('only the words: the heading stays to retype', (await text()) === '# \n\nText', await text());
  await open('# Home title'); await press('Home', 8);
  ok('shift+home takes only the words', (await ev(`${E}.getSelection()`)) === 'Home title', await ev(`${E}.getSelection()`));
  await open('# Arrow title\n\nText', 0, 2); await press('ArrowDown', 8); await press('ArrowDown', 8); await press('ArrowUp', 8); await press('ArrowUp', 8);
  ok('going back leaves nothing selected', (await ev(`[${E}.getSelection(),${E}.getCursor().ch].join()`)) === ',2', await ev(`[${E}.getSelection(),${E}.getCursor()]`));
  await open('# First\n\nText\n\n## Last', 4); await press('Home', 8); await press('Delete');
  ok('a heading at the end keeps its level', /## $/.test(await text()), await text());
});
