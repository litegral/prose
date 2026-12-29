const { run, sleep, fs } = require('./lib.cjs');
run('hd', 75000, async (a) => {
  const { ev, r, P, V, vault, shot } = a;
  let bad = 0;
  const ok = (n, v, x = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  };
  const K = {
    Enter: [13, '\r'],
    Backspace: [8],
    Delete: [46],
    Home: [36],
    End: [35],
    ArrowLeft: [37],
    ArrowRight: [39],
    ArrowUp: [38],
    ArrowDown: [40],
    Escape: [27],
  };
  const key = async (k, mod = 0) => {
    const [vk, text] = K[k];
    await a.c.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: k,
      code: k,
      windowsVirtualKeyCode: vk,
      text: mod ? undefined : text,
      modifiers: mod,
    });
    await a.c.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: k,
      code: k,
      windowsVirtualKeyCode: vk,
      modifiers: mod,
    });
    await sleep(50);
  };
  const type = async (t) => {
    for (const ch of t) {
      if (ch === '\n') await key('Enter');
      else await a.c.send('Input.insertText', { text: ch });
      await sleep(12);
    }
    await sleep(80);
  };
  await ev(`app.vault.create('H.md','x\\n').then(f=>app.workspace.getLeaf().openFile(f)).then(()=>1)`);
  await sleep(700);
  const set = async (t, l, c) => {
    await ev(
      `(()=>{const e=${V}.editor;e.setValue(${JSON.stringify(t)});e.focus();e.setCursor(${l},${c});return 1})()`,
    );
    await sleep(80);
  };
  const got = () =>
    ev(
      `(()=>{const e=${V}.editor,c=e.getCursor(),v=e.getValue().split('\\n');v[c.line]=v[c.line].slice(0,c.ch)+'‸'+v[c.line].slice(c.ch);return v.join('\\n')})()`,
    );
  const lines = () =>
    ev(
      `[...${V}.contentEl.querySelectorAll('.cm-line')].map(e=>{const p=e.querySelector('.litegral-heading-level');const c=e.cloneNode(true);c.querySelectorAll('.litegral-heading-pill,.cm-fold-indicator').forEach(x=>x.remove());return[c.innerText.trim(),p&&p.getClientRects().length?p.innerText:'']})`,
    );
  const eq = async (n, w) => {
    const g = await got();
    ok(n, g === w, [g, w]);
  };
  const D = '# Top\n\ntext\n\n## Second\nmore\n';
  await set('', 0, 0);
  await type('#');
  let l = await lines();
  ok('# shows at first', l[0][0] === '#', l);
  await type(' ');
  l = await lines();
  ok('then hides, with H1', l[0][0] === '' && l[0][1] === 'H1', l);
  await type('Hello');
  await eq('typing goes after it', '# Hello‸');
  await set('', 0, 0);
  await type('### ');
  ok('H3', (await lines())[0][1] === 'H3');
  await set(D, 2, 1);
  l = await lines();
  ok('no # anywhere, no pill', !l.some((x) => x[0].includes('#') || x[1]), l);
  const x0 = await ev(
    `(()=>{const e=${V}.contentEl.querySelectorAll('.HyperMD-header-2')[0];const w=document.createTreeWalker(e,4);let n;while(n=w.nextNode())if(n.data.includes('Second')){const g=document.createRange();g.selectNodeContents(n);return g.getBoundingClientRect().left}})()`,
  );
  await set(D, 4, 5);
  l = await lines();
  ok(
    'pill only where the cursor is',
    l.filter((x) => x[1]).length === 1 && l[4][1] === 'H2' && !l[4][0].includes('#'),
    l,
  );
  const x1 = await ev(
    `(()=>{const e=${V}.contentEl.querySelectorAll('.HyperMD-header-2')[0];const w=document.createTreeWalker(e,4);let n;while(n=w.nextNode())if(n.data.includes('Second')){const g=document.createRange();g.selectNodeContents(n);return g.getBoundingClientRect().left}})()`,
  );
  ok('text does not move', Math.abs(x0 - x1) < 0.6, [x0, x1]);
  await shot('pill', { x: 440, y: 0, width: 584, height: 330 });
  ok(
    'pill inside the pane, clear of text',
    await ev(
      `(()=>{const p=${V}.contentEl.querySelector('.litegral-heading-level').getBoundingClientRect(),c=${V}.contentEl.getBoundingClientRect();return p.left>=c.left&&p.right<=${x1}})()`,
    ),
  );
  const lv = async () =>
    ev(
      `(()=>{const p=${V}.contentEl.querySelector('.litegral-heading-level').getBoundingClientRect();const e=${V}.contentEl.querySelector('.cm-line:has(.litegral-heading-pill)');const w=document.createTreeWalker(e,4);let n,t;while(n=w.nextNode())if(!n.parentElement.closest('.litegral-heading-pill')&&n.data.trim()){const g=document.createRange();g.setStart(n,0);g.setEnd(n,1);t=g.getBoundingClientRect()}return Math.round((p.top+p.height/2-t.top-t.height/2)*10)/10})()`,
    );
  for (const [t, l] of [
    [D, 0],
    [D, 4],
    ['x\n\n### Third\n', 2],
    ['# ' + 'A long title that wraps over more than one line in this pane '.repeat(2) + '\n', 0],
  ]) {
    await set(t, l, 4);
    const d = await lv();
    ok('label level with the heading', Math.abs(d) <= 2, [t.slice(0, 12), l, d]);
  }
  // keys
  await set(D, 4, 6);
  await key('Home');
  await eq('Home', '# Top\n\ntext\n\n## ‸Second\nmore\n');
  await type('X');
  await eq('type at Home', '# Top\n\ntext\n\n## X‸Second\nmore\n');
  await set(D, 4, 3);
  await key('ArrowLeft');
  await eq('Left leaves upward', '# Top\n\ntext\n‸\n## Second\nmore\n');
  await key('ArrowRight');
  await eq('Right enters', '# Top\n\ntext\n\n## ‸Second\nmore\n');
  await key('ArrowUp');
  await key('ArrowUp');
  await key('ArrowDown');
  await key('ArrowDown');
  await eq('up and down', '# Top\n\ntext\n\n## ‸Second\nmore\n');
  await set(D, 0, 2);
  await key('ArrowLeft');
  await eq('Left at the very top stays', '# ‸Top\n\ntext\n\n## Second\nmore\n');
  await set(D, 4, 3);
  await key('Backspace');
  await eq('Backspace makes a paragraph', '# Top\n\ntext\n\n‸Second\nmore\n');
  await ev(`(${V}.editor.undo(),1)`);
  await eq('undo brings it back', '# Top\n\ntext\n\n## ‸Second\nmore\n');
  await set(D, 4, 3);
  await key('Enter');
  await eq('Enter at start pushes it down', '# Top\n\ntext\n\n\n## ‸Second\nmore\n');
  await set(D, 4, 9);
  await key('Enter');
  await eq('Enter at end', '# Top\n\ntext\n\n## Second\n‸\nmore\n');
  await set('text\n## Second\n', 0, 4);
  await key('Delete');
  await eq('Delete joins cleanly', 'text‸Second\n');
  await set('\n## Second\n', 0, 0);
  await key('Delete');
  ok('Delete on empty line keeps heading', (await ev(`${V}.editor.getValue()`)) === '## Second\n', await got());
  await set('# ', 0, 2);
  await type('## ');
  await eq('## in an H1 changes it', '## ‸');
  await set('# ', 0, 2);
  await type('# ');
  await eq('# in an H1 is harmless', '# ‸');
  await set(D, 4, 9);
  await key('Home', 8);
  await type('New');
  await eq('select to start, type over', '# Top\n\ntext\n\n## New‸\nmore\n');
  await set(D, 0, 0);
  await type('Z');
  await eq('cursor at 0', '# Z‸Top\n\ntext\n\n## Second\nmore\n');
  await set('# T\n\n```\n# not one\n```\n#tag here\n', 3, 4);
  l = await lines();
  ok('code and tags untouched', l.some((x) => x[0] === '# not one') && !l.some((x) => x[1]), l);
  await ev(`(${V}.editor.focus(),app.commands.executeCommandById('editor:select-all'),1)`).catch(() => {});
  await set(D, 0, 0);
  ok(
    'copying all keeps #',
    await ev(
      `(()=>{const e=${V}.editor;e.setSelection({line:0,ch:0},{line:5,ch:4});return e.getSelection().startsWith('# Top')})()`,
    ),
  );
  // menu
  await set(D, 4, 6);
  const [px, py] = await ev(
    `(()=>{const b=${V}.contentEl.querySelector('.litegral-heading-level').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()`,
  );
  for (const t of ['mouseMoved', 'mousePressed', 'mouseReleased'])
    await a.c.send('Input.dispatchMouseEvent', {
      type: t,
      x: px,
      y: py,
      button: t === 'mouseMoved' ? 'none' : 'left',
      clickCount: 1,
    });
  await sleep(300);
  const m = await ev(
    `[...document.querySelectorAll('.menu .menu-item')].map(e=>e.innerText.trim()+(e.querySelector('.mod-checked')||e.classList.contains('mod-checked')?'*':''))`,
  );
  ok('menu', m.join() === 'Heading 1,Heading 2*,Heading 3,Heading 4,Paragraph', m);
  ok('no tooltip', await ev(`!document.querySelector('.tooltip')`));
  await shot('pill-menu', { x: 440, y: 0, width: 584, height: 420 });
  const pick = async (t) => {
    await ev(`([...document.querySelectorAll('.menu .menu-item')].find(e=>e.innerText.trim()==='${t}').click(),1)`);
    await sleep(250);
  };
  await pick('Heading 4');
  await eq('to H4, cursor kept', '# Top\n\ntext\n\n#### Sec‸ond\nmore\n');
  ok('label follows', (await lines())[4][1] === 'H4');
  ok('still typing in the note', await ev(`document.activeElement.classList.contains('cm-content')`));
  await ev(`(${V}.contentEl.querySelector('.litegral-heading-level').click(),1)`);
  await sleep(250);
  await pick('Paragraph');
  await eq('to paragraph', '# Top\n\ntext\n\nSec‸ond\nmore\n');
  await ev(`(${V}.editor.undo(),1)`);
  await eq('one undo', '# Top\n\ntext\n\n#### Sec‸ond\nmore\n');
  // source mode, off
  await ev(`app.commands.executeCommandById('editor:toggle-source')`);
  await sleep(400);
  l = await lines();
  ok('source mode shows #', l[0][0] === '# Top' && !l.some((x) => x[1]), l);
  await ev(`app.commands.executeCommandById('editor:toggle-source')`);
  await sleep(400);
  l = await lines();
  ok('and back', !l.some((x) => x[0].includes('#')), l);
  await ev(`${P}.setOption('quietHeadings',false)`);
  await set(D, 4, 6);
  l = await lines();
  ok('off: like Obsidian', l[4][0].startsWith('##') && !l[4][1], l);
  await ev(`${P}.setOption('quietHeadings',true)`);
  await sleep(300);
  await set(D, 4, 6);
  ok('on again', (await lines())[4][1] === 'H2');
  console.log(bad + ' failed');
});
