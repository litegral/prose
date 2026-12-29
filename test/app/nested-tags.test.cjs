const { run, sleep, fs } = require('./lib.cjs');
run('ng', 58000, async (a) => {
  const { ev, r, P, V, vault, shot, c } = a;
  let bad = 0;
  const ok = (n, v, x = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  };
  await ev(
    `(async()=>{const T={'Neurons':'#neuroscience/cells','Sleep study':'#neuroscience/sleep #reading','Client call':'#work/clients/acme','Roadmap':'#work/planning','Invoice':'#work/clients/globex','Standup':'#work','Pasta':'#recipes/italian','Lisbon':'#travel/portugal/lisbon','Novel':'#reading/fiction'};for(const [n,t] of Object.entries(T))await app.vault.create(n+'.md','# '+n+'\\n'+t+'\\nSome words about it.\\n')})()`,
  );
  await sleep(2200);
  const vis = () => ev(`[...document.querySelectorAll('.litegral-tag:not(.is-folded)')].map(e=>e.dataset.tag).join()`);
  const act = () => ev(`[...document.querySelectorAll('.litegral-tag.is-active')].map(e=>e.dataset.tag).join()`);
  const cards = () => ev(`[...document.querySelectorAll('.litegral-note-card')].length`);
  const mid = (t, s = '') =>
    ev(
      `(()=>{const b=document.querySelector('.litegral-tag[data-tag="${t}"]${s}').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()`,
    );
  const click = async (t, s) => {
    const [x, y] = await mid(t, s);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await c.send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: type === 'mouseMoved' ? 'none' : 'left',
        clickCount: 1,
      });
    await sleep(450);
  };
  const key = async (k, code) => {
    for (const type of ['keyDown', 'keyUp'])
      await c.send('Input.dispatchKeyEvent', {
        type,
        key: k,
        code: k,
        windowsVirtualKeyCode: code,
        ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}),
      });
    await sleep(120);
  };
  const top = await vis();
  ok('folded at first', !top.includes('/'), top);
  await shot('tg1', { x: 0, y: 0, width: 500, height: 640 });
  await click('work');
  ok(
    'parent opens with its notes',
    (await vis()).includes('work/clients,work/planning') && (await act()) === 'work' && (await cards()) === 4,
    [await vis(), await act(), await cards()],
  );
  await click('work/clients', ' > .litegral-tag-arrow');
  ok('arrow opens only', (await vis()).includes('work/clients/acme') && (await act()) === 'work');
  await shot('tg2', { x: 0, y: 0, width: 500, height: 640 });
  await click('work/clients/acme');
  ok('nested filter', (await cards()) === 1 && (await act()) === 'work/clients/acme');
  await click('work', ' > .litegral-tag-arrow');
  ok('folding marks the parent', (await act()) === 'work' && (await cards()) === 1, [await act(), await cards()]);
  await click('work', ' > .litegral-tag-arrow');
  ok('back on the tag', (await act()) === 'work/clients/acme');
  await click('work');
  await click('work');
  ok('second click folds, notes stay', !(await vis()).includes('work/') && (await cards()) === 4, [
    await vis(),
    await cards(),
  ]);
  await click('work');
  await click('work/clients');
  await ev(`${P}.newNote()`);
  await sleep(1100);
  const F = () => ev(`[${V}.file.path,${V}.getViewData(),${V}.editor.getCursor().line,${V}.editor.getCursor().ch]`);
  let f = await F();
  ok('new note has the tag', f[1] === '# \n\n#work/clients' && f[2] === 0 && f[3] === 2, f);
  ok('card listed', (await cards()) === 3, await cards());
  await shot('tg3');
  await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Standup.md'))`);
  await sleep(2600);
  ok('left blank: gone', !fs.existsSync(vault + f[0]) && (await cards()) === 2, [f[0], await cards()]);
  await ev(`${P}.newNote()`);
  await sleep(1000);
  await c.send('Input.insertText', { text: 'Kickoff' });
  await key('Enter', 13);
  await c.send('Input.insertText', { text: 'First words' });
  await sleep(2600);
  const d = fs.existsSync(vault + 'Kickoff.md') && fs.readFileSync(vault + 'Kickoff.md', 'utf8');
  ok(
    'typed note is named and kept',
    d && d.startsWith('# Kickoff\nFirst words') && d.trimEnd().endsWith('#work/clients'),
    d,
  );
  await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Standup.md'))`);
  await sleep(1500);
  ok('still there, listed', fs.existsSync(vault + 'Kickoff.md') && (await cards()) === 3);
  await ev(`(${P}.tagList.select(null),1)`);
  await sleep(300);
  await ev(`${P}.newNote()`);
  await sleep(900);
  f = await F();
  ok('no tag in Notes', f[1] === '# ', f);
  await ev(`(document.querySelector('.litegral-tag[data-tag="work"]').focus(),1)`);
  await key('ArrowLeft', 37);
  ok('key folds', !(await vis()).includes('work/'));
  await key('ArrowRight', 39);
  await key('ArrowRight', 39);
  ok('keys open and step in', (await ev(`document.activeElement.dataset.tag`)) === 'work/clients');
  await key('ArrowLeft', 37);
  await key('ArrowLeft', 37);
  ok('key steps out', (await ev(`document.activeElement.dataset.tag`)) === 'work');
  const [x, y] = await mid('work/planning');
  for (const type of ['mousePressed', 'mouseReleased'])
    await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'right', clickCount: 1 });
  await sleep(300);
  const m = await ev(`[...document.querySelectorAll('.menu .menu-item-title')].map(e=>e.innerText).join()`);
  ok('menu', m === 'New note here,Rename,Fold all tags,Change icon', m);
  await shot('tg4', { x: 0, y: 0, width: 500, height: 640 });
  await ev(`([...document.querySelectorAll('.menu .menu-item')][0]?.click(),1)`);
  await sleep(1300);
  f = await F();
  ok('new note here', f[1].endsWith('#work/planning'), f);
  await ev(
    `app.plugins.disablePlugin('prose-by-litegral').then(()=>app.plugins.enablePlugin('prose-by-litegral')).then(()=>1)`,
  );
  await sleep(1500);
  ok('open tags remembered', (await vis()).includes('work/'), await vis());
  ok('nothing deleted on reload', fs.existsSync(vault + 'Kickoff.md'));
  console.log(bad + ' failed');
});
