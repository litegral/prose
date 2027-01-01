// The current heading, compared with where the headings really are on the page, in both views.
const { run, sleep, fs } = require('./lib.cjs');
run('op', 100000, async ({ ev, V, vault, c }) => {
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const p = (n) => Array(n).fill('Some words that fill the page so it can scroll, line after line, as real notes do.').join('\n\n');
  const note = (name, sizes, top = '') => fs.writeFileSync(`${vault}${name}.md`, `${top}# ${name}\n\n` + sizes.map((n, i) => `## S${i}\n\n${p(n)}`).join('\n\n') + '\n');
  note('Ends', [14, 9, 12, 20, 3, 1, 2]);
  note('Props', [8, 20, 1, 1, 1], '---\na: 1\nb: 2\n---\n');
  note('Long end', [4, 9, 40]);
  note('Short', [3, 1, 1, 3]);
  note('Fits', [0, 0]);
  await sleep(900);
  const S = `(${V}.getMode()==='preview'?${V}.previewMode.containerEl.querySelector('.markdown-preview-view')??${V}.previewMode.containerEl:${V}.editor.cm.scrollDOM)`;
  // cur: what the bars say. above: the last heading whose top is over 120 px. seen: all headings on screen.
  const look = () => ev(`(()=>{const s=${S},r=s.getBoundingClientRect();const all=[...s.querySelectorAll('.HyperMD-header-2,h2')].filter(e=>e.offsetParent).map(e=>[+/S(\\d+)/.exec(e.textContent)?.[1],Math.round(e.getBoundingClientRect().top-r.top)]);const on=all.filter(x=>x[1]>=0&&x[1]<r.height);return {cur:[...${V}.contentEl.querySelectorAll('.litegral-toc-bar')].findIndex(e=>e.classList.contains('is-current')),above:all.filter(x=>x[1]<=Math.min(120,r.height/4)).at(-1)?.[0]??null,on,left:s.scrollHeight-s.clientHeight-s.scrollTop}})()`);
  const scroll = async (code, ms = 250) => { await ev(`(()=>{const s=${S};${code};return 1})()`); await sleep(ms); };
  const toEnd = async () => { for (let i = 0; i < 4; i++) await scroll('s.scrollTop=s.scrollHeight'); };
  for (const mode of ['source', 'preview']) for (const [name, count] of [['Ends', 7], ['Props', 5], ['Long end', 3], ['Short', 4]]) {
    const label = `${mode}, ${name}: `;
    await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('${name}.md'),{state:{mode:'${mode}'}}).then(()=>1)`); await sleep(900);
    await scroll('s.scrollTop=0');
    ok(label + 'first at the top', (await look()).cur === 0, await look());
    await toEnd();
    ok(label + 'last at the end', (await look()).cur === count - 1, await look());
    await scroll('s.scrollTop=0', 400); await scroll('s.scrollTop=s.scrollHeight', 700);
    const jump = await look();
    ok(label + 'right after a fast jump', jump.left > 1 ? jump.cur === (jump.above ?? jump.cur) || jump.on.some(([i]) => i === jump.cur) : jump.cur === count - 1, jump);
    await scroll('s.scrollTop=0', 300);
    const turns = [], wrong = [];
    for (let i = 0; i < 300; i++) {
      await scroll('s.scrollTop+=60', 30);
      const now = await look();
      if (turns.at(-1) !== now.cur) turns.push(now.cur);
      if (now.left > 700 && now.above !== null && now.cur !== now.above) wrong.push(now);
      if (now.left < 2) break;
    }
    ok(label + 'each has its turn, in order', turns.join() === [...Array(count).keys()].join(), turns);
    ok(label + 'never off on the way', !wrong.length, wrong.slice(0, 2));
  }
  // A click in the list keeps its heading, also where it cannot reach the top.
  await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Ends.md'),{state:{mode:'source'}}).then(()=>1)`); await sleep(900);
  for (const i of [5, 4, 6, 1]) {
    await ev(`(${V}.contentEl.querySelectorAll('.litegral-toc-item')[${i}].click(),1)`); await sleep(700); await scroll('s.scrollTop-=5');
    ok('a clicked heading stays current: ' + i, (await look()).cur === i, await look());
  }
  await scroll('s.scrollTop=0', 400);
  ok('until the user scrolls on', (await look()).cur === 0, await look());
  // Nothing to scroll.
  await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Fits.md'),{state:{mode:'source'}}).then(()=>{${V}.editor.focus();${V}.editor.setCursor(${V}.editor.lastLine(),0);return 1})`); await sleep(600);
  if ((await look()).left <= 1 && await ev(`${V}.editor.cm.hasFocus`)) {
    ok('a short note follows the cursor', (await look()).cur === 1, await look());
    await ev(`(${V}.editor.setCursor(2,3),1)`); await sleep(200);
    ok('and back', (await look()).cur === 0, await look());
  }
  ok('no errors', !(await ev(`ERR.filter(e=>/prose/i.test(e))`)).length, await ev('ERR'));
});
