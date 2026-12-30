const { run, sleep, fs } = require('./lib.cjs');
run('nw', 85000, async (a) => {
  const { ev, r, P, V, vault, shot } = a;
  const N = P + '.privateNotes';
  let bad = 0;
  const ok = (n, v, x = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  };
  const ls = () => fs.readdirSync(vault);
  await ev(
    `(async()=>{${N}.hello.supported=async()=>false;window.FC=null;${P}.pageCursor=()=>FC;await ${P}.setOption('smartLists',false);for(const p of ['daily-notes','canvas','bases'])await app.internalPlugins.plugins[p].enable(true)})()`,
  );
  await sleep(400);
  const mouse = async (x, y, ...t) => {
    await ev(`FC={x:${x},y:${y}}`);
    for (const type of t)
      await a.c.send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: type === 'mouseMoved' ? 'none' : 'left',
        clickCount: 1,
      });
  };
  const mid = (s) =>
    ev(
      `(()=>{const b=document.querySelector('${s}').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()`,
    );
  const op = () => ev(`+getComputedStyle(document.querySelector('.litegral-new-more')).opacity`);
  const pen = await mid('.litegral-new-note');
  ok('arrow hidden at rest', (await op()) === 0);
  await mouse(...pen, 'mouseMoved');
  for (let i = 0; i < 15 && (await op()) < 1; i++) {
    await mouse(pen[0] + (i % 2), pen[1], 'mouseMoved');
    await sleep(200);
  }
  ok('arrow on hover', (await op()) === 1);
  ok('pen did not move', (await mid('.litegral-new-note')).join() === pen.join());
  await mouse(...(await mid('.litegral-new-more')), 'mouseMoved', 'mousePressed', 'mouseReleased');
  await sleep(300);
  const items = () => ev(`[...document.querySelectorAll('.menu .menu-item-title')].map(e=>e.innerText)`);
  ok('menu', (await items()).join() === 'Note,Private note,From template,Canvas,Base,Daily note', await items());
  await shot('new-menu', { x: 0, y: 0, width: 760, height: 330 });
  const pick = async (t) => {
    await ev(`([...document.querySelectorAll('.menu .menu-item')].find(e=>e.innerText.trim()==='${t}').click(),1)`);
    await sleep(1100);
  };
  const menu = async () => {
    await ev(`(${P}.showNewMenu(document.querySelector('.litegral-new')),1)`);
    await sleep(250);
  };
  await pick('Canvas');
  await mouse(700, 400, 'mouseMoved');
  await sleep(400);
  ok(
    'arrow lets go after picking',
    (await op()) === 0 && (await ev(`!document.querySelector('.litegral-new.is-open')`)),
  );
  ok('canvas opens', (await ev(`${V}.getViewType()`)) === 'canvas');
  await menu();
  await pick('Base');
  ok('base opens', (await ev(`${V}.getViewType()`)) === 'bases');
  await menu();
  await pick('Daily note');
  ok('daily note opens', /^\d{4}-/.test(await ev(`${V}.file.basename`)));
  await menu();
  await pick('Note');
  ok('note opens in its heading', (await ev(`[${V}.getViewData(),${V}.editor.getCursor().ch].join()`)) === '# ,2');
  // private
  await menu();
  await pick('Private note');
  ok('asks for a password first', await ev(`!!document.querySelector('.litegral-lock-modal')`));
  await ev(
    `(()=>{const f=document.querySelector('.litegral-lock-modal form');f.querySelectorAll('input[type=password]').forEach(i=>i.value='some password');f.requestSubmit()})()`,
  );
  await sleep(1600);
  ok(
    'private note open, cursor in heading',
    (await ev(
      `[${V}.getViewData(),${V}.editor.getCursor().ch,!!${V}.litegralPrivate?.open,document.activeElement.classList.contains('cm-content')].join()`,
    )) === '# ,2,true,true',
    await ev(
      `[${V}.getViewData(),${V}.editor.getCursor(),${V}.litegralPrivate?.open,document.activeElement.className]`,
    ),
  );
  let leak = false;
  await a.c.send('Input.insertText', { text: 'Diary' });
  await a.c.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    text: '\r',
  });
  await a.c.send('Input.insertText', { text: 'NEWSECRET #mood text' });
  for (let i = 0; i < 35; i++) {
    for (const f of ls().filter((f) => /^(Diary|Untitled).*md$/.test(f)))
      if (fs.readFileSync(vault + f, 'utf8').includes('NEWSECRET')) leak = true;
    await sleep(100);
  }
  ok('never readable on disk', !leak);
  ok('renamed after its heading', ls().includes('Diary.md'), ls());
  ok(
    'tag label in private preview',
    await ev(
      `[...document.querySelectorAll('.litegral-note-card')].some(c=>c.innerText.includes('Diary')&&c.querySelector('.litegral-note-tag')?.innerText.includes('mood'))`,
    ),
  );
  await menu();
  await pick('Private note');
  await sleep(300);
  const blank = await ev(`${V}.file.path`);
  await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Weekly review.md')).then(()=>1)`);
  await sleep(2600);
  ok('blank private note goes away', !ls().includes(blank), [blank, ls()]);
  ok('written private note stays', ls().includes('Diary.md'));
  await sleep(1200);
  await ev(`${N}.lockAll()`);
  await sleep(600);
  ok(
    'locked again: bars, no tag',
    await ev(
      `(()=>{const c=[...document.querySelectorAll('.litegral-note-card')].find(c=>c.innerText.includes('Diary'));return !!c.querySelector('.litegral-censored')&&!c.querySelector('.litegral-note-tag')&&!document.body.innerHTML.includes('NEWSECRET')})()`,
    ),
  );
  // cards
  fs.writeFileSync(
    vault + 'Untitled.canvas',
    JSON.stringify({
      nodes: [
        { id: 'a', type: 'text', text: '**Plan** the trip', x: 0, y: 0, width: 200, height: 100 },
        { id: 'b', type: 'file', file: 'Weekly review.md', x: 0, y: 200, width: 200, height: 100 },
      ],
      edges: [],
    }),
  );
  fs.writeFileSync(
    vault + 'Untitled.base',
    'views:\n  - type: table\n    name: All notes\n  - type: cards\n    name: Gallery\n',
  );
  fs.writeFileSync(vault + 'Bad.canvas', '{oops');
  fs.writeFileSync(vault + 'Trip.md', '# Trip\nPacking for #travel and #music/live, see C#4 or #12 and `#fake`\n');
  await sleep(3500);
  const card = (t) =>
    ev(
      `(()=>{const c=[...document.querySelectorAll('.litegral-note-card')].find(c=>c.querySelector('.litegral-note-title').innerText==='${t}'&&(${t === 'Untitled'}?c.querySelector('.litegral-note-type'):1));return c&&[c.querySelector('.litegral-note-body').innerText,c.querySelector('.litegral-note-date').innerText,[...c.querySelectorAll('.litegral-note-tag')].map(e=>e.innerText+(e.querySelector('.litegral-note-tag-icon')?'*':''))]})()`,
    );
  const bodies = await ev(
    `[...document.querySelectorAll('.litegral-note-card:has(.litegral-note-type)')].map(c=>c.innerText.replace(/\\n+/g,' | '))`,
  );
  r('other cards', bodies);
  ok('date first', bodies.every((b) => /\d{4} · (Canvas|Base)$/.test(b)), bodies);
  const pressed = await ev(`(()=>{const rules=[...document.styleSheets].flatMap(s=>{try{return [...s.cssRules]}catch{return []}}).filter(r=>r.selectorText==='.litegral-note-card.is-active:active');return rules.length})()`);
  ok('a click on the open note answers', pressed === 1, pressed);
  ok(
    'canvas and base text',
    bodies.some((b) => b.includes('Plan the trip, Weekly review')) &&
      bodies.some((b) => b.includes('All notes, Gallery')) &&
      bodies.some((b) => b.startsWith('Bad')),
  );
  const t = await card('Trip');
  r('trip', t);
  ok('only real tags get labels', t[2].join() === 'travel*,live*', t);
  await shot('new-cards', { x: 0, y: 0, width: 760, height: 800 });
  await ev(`${P}.setOption('tagIcons',false)`);
  await sleep(500);
  ok('icons off: plain #', (await card('Trip'))[2].join() === '#travel,#live', await card('Trip'));
  await ev(`${P}.setOption('tagIcons',true)`);
  await sleep(500);
  ok('and back', (await card('Trip'))[2].join() === 'travel*,live*');
  await ev(`${P}.setOption('otherFiles',false)`);
  await sleep(300);
  ok('option hides them', await ev(`!document.querySelector('.litegral-note-type')`));
  await ev(`${P}.setOption('otherFiles',true)`);
  await sleep(300);
  await ev(`app.internalPlugins.plugins.canvas.disable(true)`);
  await menu();
  ok('canvas off: not offered', (await items()).join() === 'Note,Private note,From template,Base,Daily note', await items());
  await ev(`(document.body.click(),1)`);
  await ev(`(document.body.classList.replace('theme-dark','theme-light'),1)`);
  await sleep(300);
  await shot('new-light', { x: 0, y: 0, width: 760, height: 800 });
  console.log(bad + ' failed');
});
