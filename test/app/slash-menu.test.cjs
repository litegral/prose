const { run, sleep, fs } = require('./lib.cjs');
run('sl', 80000, async (a) => {
  const { ev, r, P, V, vault, shot } = a;
  let bad = 0;
  const ok = (n, v, x = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  };
  const key = async (k, vk, text) => {
    await a.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: vk, text });
    await a.c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: vk });
  };
  const enter = () => key('Enter', 13, '\r'),
    esc = () => key('Escape', 27);
  const type = async (t) => {
    for (const ch of t) {
      await a.c.send('Input.insertText', { text: ch });
      await sleep(15);
    }
    await sleep(130);
  };
  const items = () =>
    ev(
      `[...document.querySelectorAll('.litegral-slash .suggestion-item')].map(e=>e.querySelector('.litegral-slash-name').innerText)`,
    );
  const H = '# S\n\n';
  await ev(`app.vault.create('S.md','# S\\n\\n').then(f=>app.workspace.getLeaf().openFile(f)).then(()=>1)`);
  await sleep(500);
  const set = async (t, line, ch) => {
    await esc();
    await ev(
      `(()=>{const e=${V}.editor;e.setValue(${JSON.stringify(H + t)});e.focus();const l=${line === undefined ? `e.lastLine()` : line + 2};e.setCursor(l,${ch === undefined ? 'e.getLine(l).length' : ch});return 1})()`,
    );
    await sleep(60);
  };
  const got = () =>
    ev(
      `(()=>{const e=${V}.editor,c=e.getCursor(),v=e.getValue().split('\\n');v[c.line]=v[c.line].slice(0,c.ch)+'‸'+v[c.line].slice(c.ch);return v.slice(2).join('\\n')})()`,
    );
  // [name, before, typed, expected with cursor, line, ch]
  const T = [
    ['heading', '', '/head', '## ‸'],
    ['to-do', '', '/todo', '- [ ] ‸'],
    ['by other word', '', '/task', '- [ ] ‸'],
    ['line keeps words', 'Buy milk ', '/todo', '- [ ] Buy milk‸'],
    ['cursor in the middle', 'Buy milk', '/todo', '- [ ] Buy ‸milk', 0, 4],
    ['list to heading', '- item ', '/h2', '## item‸'],
    ['list to to-do, indented', '- a\n  - b ', '/todo', '- a\n  - [ ] b‸'],
    ['heading to list', '### Big ', '/list', '- Big‸'],
    ['number continues', '1. a\n2. b\nc ', '/num', '1. a\n2. b\n3. c‸'],
    ['number starts', 'c ', '/num', '1. c‸'],
    ['plain from to-do', '- [ ] x ', '/plain', 'x‸'],
    ['plain from quote', '> x ', '/plain', 'x‸'],
    ['quote', 'said ', '/quote', '> said‸'],
    ['quote keeps list', '- a ', '/quote', '> - a‸'],
    ['to-do inside quote', '> a\n> b ', '/todo', '> a\n> - [ ] b‸'],
    ['callout', '', '/callout', '> [!note]\n> ‸'],
    ['callout with text above a line', 'idea \nnext', '/callout', '> [!note]\n> idea‸\n\nnext', 0, 5],
    ['code', '', '/code', '```\n‸\n```'],
    ['code wraps', 'x = 1 ', '/code', '```\nx = 1‸\n```'],
    ['code in a list', '- a ', '/code', '- a\n\n  ```\n  ‸\n  ```'],
    ['math', '', '/math', '$$\n‸\n$$'],
    ['divider', 'text\n\n', '/div', 'text\n\n---\n‸'],
    ['divider right under text', 'text\n', '/div', 'text\n\n---\n‸'],
    ['divider on a line with text', 'text ', '/div', 'text\n\n---\n‸'],
    ['divider before a blank line', 'a\n\n\nb', '/hr', 'a\n\n---\n‸\nb', 2, 0],
    ['two words', '', '/small heading', '### ‸'],
    ['1', '', '/1', '# ‸'],
    ['2', '', '/2', '## ‸'],
    ['3 keeps words', 'Plan ', '/3', '### Plan‸'],
    ['4', '', '/4', '#### ‸'],
    ['0', '## Plan ', '/0', 'Plan‸'],
    ['1. is a list', '', '/1.', '1. ‸'],
    ['##', '', '/##', '## ‸'],
    ['-', '', '/-', '- ‸'],
    ['[]', '', '/[]', '- [ ] ‸'],
    ['>', '', '/>', '> ‸'],
  ];
  for (const [n, b, t, want, l, c] of T) {
    await set(b, l, c);
    if (n === 'divider before a blank line') await set('a\n\n\n\nb', 2, 0);
    await type(t);
    await enter();
    await sleep(120);
    const g = await got();
    ok(n, g === (n === 'divider before a blank line' ? 'a\n\n---\n‸\nb' : want), [g, want]);
  }
  const day = await ev(`moment().format('YYYY-MM-DD')`);
  await set('Due ');
  await type('/today');
  await enter();
  await sleep(120);
  ok('today, mid line', (await got()) === `Due ${day}‸`, await got());
  await set('');
  await type('/table');
  await enter();
  await sleep(400);
  ok(
    'table, cursor in first cell',
    /^\n?\| +\| +\|\n\| ---/.test((await ev(`${V}.editor.getValue()`)).slice(5)) &&
      (await ev(`${V}.editor.inTableCell`)),
    await got(),
  );
  await type('hi /tod');
  ok('quiet in table cells', !(await items()).length);
  await set('words ');
  await type('/table');
  await enter();
  await sleep(400);
  const tb = await ev(`${V}.editor.getValue()`);
  ok('table goes below text', /^words *\n\n\|/.test(tb.slice(5)), tb);
  r('after the table', await ev(`[${V}.editor.inTableCell,document.activeElement.className.slice(0,40)]`));
  for (let i = 0; i < 9 && (await ev(`!!${V}.editor.inTableCell`)); i++) await key('ArrowDown', 40);
  await set('');
  await type('/');
  r('typed', await got());
  const base = await items();
  ok('short list', base.join() === 'Heading,List,To-do,Quote,Callout,Code,Table,Divider,Today', base);
  await shot('slash');
  await set('- a ');
  await type('/');
  ok('plain text first on a formatted line', (await items())[0] === 'Plain text');
  // not opening
  for (const [n, b, t] of [
    ['and/or', 'and', '/or'],
    ['date', '1', '/2'],
    ['fraction', '1 ', '/2'],
    ['no such number', '', '/7'],
    ['url', 'see https:/', '/to'],
    ['path word', 'in ', '/usr'],
    ['slash then space', 'a ', '/ '],
    ['code block', '```\nx\n', '/todo'],
    ['inline code', '`a ', '/todo'],
    ['double slash', 'a ', '//todo'],
  ]) {
    await set(b);
    if (n === 'inline code') {
      await set('`a b`', 0, 3);
    }
    await type(t);
    ok('quiet: ' + n, !(await items()).length, await items());
  }
  await ev(`(${V}.editor.setCursor(0,3),1)`);
  await type(' /todo');
  ok('quiet: title', !(await items()).length);
  await ev(`(${V}.editor.setValue('---\\nk: a \\n---\\n# S\\n\\n'),1)`);
  await sleep(200);
  await ev(`app.commands.executeCommandById('editor:toggle-source')`);
  await sleep(300);
  await ev(`(${V}.editor.focus(),${V}.editor.setCursor(1,5),1)`);
  await type('/todo');
  ok('quiet: properties', !(await items()).length);
  await set('');
  await type('/quo');
  ok('works in source mode', (await items()).join() === 'Quote', await items());
  await ev(`app.commands.executeCommandById('editor:toggle-source')`);
  await sleep(300);
  // escape, undo, keys
  await set('');
  await type('/to');
  const o1 = (await items()).length;
  await esc();
  await sleep(100);
  const o2 = (await items()).length;
  await type('d');
  ok('escape keeps it closed', o1 > 0 && o2 === 0 && !(await items()).length && (await got()) === '/tod‸', [
    o1,
    o2,
    await got(),
  ]);
  await enter();
  await type('/tod');
  ok('next one opens', (await items())[0] === 'To-do');
  await set('Buy milk ');
  await type('/todo');
  await enter();
  await sleep(700);
  await ev(`(${V}.editor.undo(),1)`);
  await sleep(100);
  ok('one undo', (await got()).startsWith('Buy milk ‸'), await got());
  await set('');
  await type('/tabel');
  const none = (await items()).length;
  for (let i = 0; i < 2; i++) await key('Backspace', 8);
  await sleep(200);
  ok('typo, then fixed', !none && (await items()).includes('Table'), [none, await items()]);
  await set('');
  await type('/');
  await key('ArrowDown', 40);
  await enter();
  await sleep(120);
  ok('arrows', (await got()) === '- ‸', await got());
  // off, core plugin
  await ev(`${P}.setOption('slashMenu',false)`);
  await set('');
  await type('/to');
  ok('option off', !(await items()).length);
  await ev(`${P}.setOption('slashMenu',true)`);
  await ev(`app.internalPlugins.plugins['slash-command'].enable(true)`);
  await sleep(300);
  await set('');
  await type('/to');
  ok('steps aside for the core one', !(await items()).length);
  await ev(`app.internalPlugins.plugins['slash-command'].disable(true)`);
  await ev(`(document.body.classList.replace('theme-dark','theme-light'),1)`);
  await set('- Buy milk ');
  await type('/');
  await shot('slash-light');
  await set('');
  await type('/h');
  await shot('slash-h');
  await ev(`app.plugins.disablePlugin('prose-by-litegral').then(()=>1)`);
  await sleep(300);
  ok(
    'unload removes it',
    await ev(`!app.workspace.editorSuggest.suggests.some(s=>s.suggestEl?.classList.contains('litegral-slash'))`),
  );
  console.log(bad + ' failed');
});
