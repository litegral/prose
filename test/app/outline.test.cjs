const { run, sleep, fs } = require('./lib.cjs');
run('toc', 75000, async (a) => {
  const { ev, r, P, V, vault, shot } = a;
  const N = P + '.privateNotes';
  let bad = 0;
  const ok = (n, v, x = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  };
  const para = Array(14)
    .fill('Some words that fill the page so it can scroll, line after line, as real notes do.')
    .join('\n\n');
  fs.writeFileSync(
    vault + 'Long.md',
    '---\nk: 1\n---\n# Long\n\nintro\n\n## Getting **started**\n' +
      para +
      '\n\n### Install [[Other|it]]\n' +
      para +
      '\n\n```js\n# not a heading\n```\n\n## Using it every day\n' +
      para +
      '\n\n#### Deep one\n' +
      para +
      '\n\n## The end\nbye\n',
  );
  fs.writeFileSync(vault + 'One.md', '# One\n\n## Only\nx\n');
  fs.writeFileSync(
    vault + 'Many.md',
    '# Many\n' + Array.from({ length: 90 }, (_, i) => '## Heading ' + i + '\ntext\n').join('\n'),
  );
  await sleep(700);
  const open = (n, s = '{}') =>
    ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('${n}.md'),${s}).then(()=>1)`);
  const T = `${V}.contentEl.querySelector('.litegral-toc')`;
  const st = () =>
    ev(
      `(()=>{const t=${T};return{n:t.querySelectorAll('.litegral-toc-bar').length,items:[...t.querySelectorAll('.litegral-toc-item')].map(e=>e.innerText||e.textContent),cur:[...t.querySelectorAll('.litegral-toc-bar')].findIndex(e=>e.classList.contains('is-current')),vis:t.getClientRects().length>0,open:t.classList.contains('is-open')}})()`,
    );
  await open('Long');
  await sleep(700);
  let s = await st();
  ok(
    'headings, no title or code',
    s.items.join('|') === 'Getting started|Install it|Using it every day|Deep one|The end',
    s.items,
  );
  ok('first is current', s.cur === 0, s);
  await shot('toc-rest');
  ok(
    'bars stay in the margin',
    await ev(
      `(()=>{const l=${V}.contentEl.querySelector('.cm-line').getBoundingClientRect().right;return ${T}.querySelector('.litegral-toc-bars').getBoundingClientRect().left>=l-1})()`,
    ),
    await ev(
      `[${V}.contentEl.querySelector('.cm-line').getBoundingClientRect().right,${T}.querySelector('.litegral-toc-bars').getBoundingClientRect().left]`,
    ),
  );
  const [x, y] = await ev(
    `(()=>{const b=${T}.querySelector('.litegral-toc-bars').getBoundingClientRect();return[b.left+8,b.top+b.height/2]})()`,
  );
  for (let i = 0; i < 8 && !(await st()).open; i++) {
    await a.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + (i % 2), y });
    await sleep(200);
  }
  ok('opens on hover', (await st()).open);
  await sleep(200);
  await shot('toc-open');
  const click = async (i) => {
    const [cx, cy] = await ev(
      `(()=>{const b=${T}.querySelectorAll('.litegral-toc-item')[${i}].getBoundingClientRect();return[b.left+20,b.top+b.height/2]})()`,
    );
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await a.c.send('Input.dispatchMouseEvent', {
        type,
        x: cx,
        y: cy,
        button: type === 'mouseMoved' ? 'none' : 'left',
        clickCount: 1,
      });
    await sleep(700);
  };
  for (const i of [2, 4, 1]) {
    await click(i);
    const top = await ev(
      `(()=>{const v=${V}.editor.cm;const l=[...v.contentDOM.querySelectorAll('.cm-line.HyperMD-header')].find(e=>e.innerText.includes(${JSON.stringify(['', 'Install', 'Using', '', 'The end'][i])}));return l?Math.round(l.getBoundingClientRect().top-v.scrollDOM.getBoundingClientRect().top):null})()`,
    );
    ok('jump ' + i, top !== null && top >= 0 && (top < 90 || i === 4) && (await st()).cur === i, [
      top,
      (await st()).cur,
    ]);
  }
  await a.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x - 300, y: y });
  await sleep(500);
  ok('closes on leave', !(await st()).open);
  await ev(`(${V}.editor.cm.scrollDOM.scrollTop=0,1)`);
  await sleep(500);
  ok('follows scrolling up', (await st()).cur === 0, await st());
  const seen = await ev(
    `(async()=>{const d=${V}.editor.cm.scrollDOM,s=[];for(let i=0;i<40;i++){d.scrollTop+=d.scrollHeight/40;await new Promise(r=>setTimeout(r,45));const k=[...${T}.querySelectorAll('.litegral-toc-bar')].findIndex(e=>e.classList.contains('is-current'));if(s.at(-1)!==k)s.push(k)}return s})()`,
  );
  ok('follows scrolling down', seen.join().startsWith('0,1,2,3'), seen);
  // typing, focus mode
  await ev(`(${V}.editor.cm.scrollDOM.scrollTop=0,${V}.editor.focus(),${V}.editor.setCursor(5,5),1)`);
  await ev(`(${V}.editor.replaceSelection('\\n\\n## Brand new\\n'),1)`);
  await a.c.send('Input.insertText', { text: 'typed' });
  await sleep(700);
  ok('new heading shows up', (await st()).items[0] === 'Brand new', (await st()).items);
  ok(
    'hidden while typing',
    await ev(`!document.body.classList.contains('litegral-focus')||getComputedStyle(${T}).opacity<0.1`),
  );
  // reading view
  await open('Long', `{state:{mode:'preview'}}`);
  await sleep(900);
  ok('reading view', (await st()).n === 6 && (await ev(`${V}.getMode()`)) === 'preview', await st());
  await ev(`(${T}.querySelectorAll('.litegral-toc-item')[3].click(),1)`);
  await sleep(900);
  ok(
    'jump in reading view',
    await ev(
      `(()=>{const h=[...${V}.previewMode.containerEl.querySelectorAll('h2')].find(e=>e.innerText.includes('Using it'));const t=h&&h.getBoundingClientRect().top-${V}.previewMode.containerEl.getBoundingClientRect().top;return t>-5&&t<120})()`,
    ),
  );
  ok('current there', (await st()).cur === 3, (await st()).cur);
  await open('Long', `{state:{mode:'source'}}`);
  await open('One');
  await sleep(500);
  ok('hidden with one heading', !(await st()).vis);
  await open('Many');
  await sleep(500);
  ok(
    '90 headings fit',
    await ev(
      `(()=>{const t=${T}.querySelector('.litegral-toc-bars').getBoundingClientRect(),v=${V}.contentEl.getBoundingClientRect(),l=${T}.querySelector('.litegral-toc-bars').lastElementChild.getBoundingClientRect();return t.top>v.top&&t.bottom<v.bottom&&l.bottom<=t.bottom+1})()`,
    ),
  );
  await shot('toc-many');
  // private
  await ev(`(${N}.hello.supported=async()=>false,${N}.setUp(),1)`);
  await sleep(700);
  await ev(
    `(()=>{const f=document.querySelector('.litegral-lock-modal form');f.querySelectorAll('input[type=password]').forEach(i=>i.value='some password');f.requestSubmit()})()`,
  );
  await sleep(900);
  await open('Long');
  await ev(`(async()=>{await ${N}.unlock('some password');await ${N}.lockNote(app.vault.getFileByPath('Long.md'))})()`);
  await sleep(800);
  s = await st();
  ok(
    'locked: headings gone from the page',
    !s.vis && s.n === 0 && !(await ev(`document.body.innerHTML.includes('Getting started')`)),
    s,
  );
  await ev(`(async()=>{await ${N}.unlock('some password');await ${N}.reveal(${V})})()`);
  await sleep(700);
  ok('unlocked: back', (await st()).n === 6, await st());
  await ev(`(${N}.lockAll(),1)`);
  await sleep(60);
  ok('lock now: gone at once', !(await ev(`document.body.innerHTML.includes('Getting started')`)));
  // split, light, off/on
  await ev(
    `(async()=>{const l=app.workspace.getLeaf('split');await l.openFile(app.vault.getFileByPath('Many.md'));document.body.classList.replace('theme-dark','theme-light')})()`,
  );
  await sleep(700);
  ok('one per note', await ev(`document.querySelectorAll('.mod-root .litegral-toc').length===2`));
  await shot('toc-split');
  await ev(`${P}.setOption('outline',false)`);
  await sleep(300);
  ok('off removes all', await ev(`!document.querySelector('.litegral-toc')`));
  await ev(`${P}.setOption('outline',true)`);
  await sleep(300);
  ok('on again', await ev(`document.querySelectorAll('.litegral-toc').length===2`));
  console.log(bad + ' failed');
});
