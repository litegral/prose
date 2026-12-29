const { run, sleep, fs } = require('./lib.cjs');
run('qr', 58000, async (a) => {
  const { ev, r, P, V, vault, shot, c } = a;
  let bad = 0;
  const ok = (n, v, x = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  };
  const F = {
    Q1: '---\r\ntitle: work\r\ntags: [work, "work/clients", homework] # work\r\nother: work\r\n---\r\n# Q1 😀 #work\r\n#Work/clients/acme, #workshop and `#work` text\r\n```\r\n#work\r\n```\r\nhttps://x.y/#work end #work.\r\n',
    Q2: '---\ntags:\n  - work\n  - reading\ntag: work\naliases:\n  - work\n---\nBody [[Q1#work]] #reading\n',
    Q3: '# Q3\n#homework #job/old\n',
    Q4: '# Q4\n#work/planning\n',
    Q5: '---\ntags: work, other\n---\n# Q5\n',
    Q6: '# Q6\n#work\n',
  };
  await ev(
    `(async()=>{for(const [n,t] of Object.entries(${JSON.stringify(F)}))await app.vault.create(n+'.md',t);await ${P}.tagIcons.set('work','lucide-anchor')})()`,
  );
  await sleep(2200);
  const disk = (n) => fs.readFileSync(vault + n + '.md', 'utf8');
  const all = () => Object.keys(F).map(disk).join('~');
  const base = all();
  const others = () =>
    fs
      .readdirSync(vault)
      .filter((f) => f.endsWith('.md') && !/^Q\d/.test(f))
      .map((f) => f + fs.readFileSync(vault + f, 'utf8'))
      .join('~');
  const rest = others();
  await ev(`(document.querySelector('[data-tag="work"]').click(),1)`);
  await sleep(400);
  await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Q6.md'))`);
  await sleep(700);
  await ev(`(${V}.editor.focus(),${V}.editor.setCursor(1,5),1)`);
  await c.send('Input.insertText', { text: ' unsaved words' });
  const ask = async (t) => {
    await ev(
      `(document.querySelector('[data-tag="${t}"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:80,clientY:300})),1)`,
    );
    await sleep(250);
    await ev(`([...document.querySelectorAll('.menu .menu-item')].find(e=>e.innerText.trim()==='Rename').click(),1)`);
    await sleep(400);
  };
  const type = async (t) => {
    await c.send('Input.insertText', { text: t });
    await sleep(250);
  };
  const dlg = () =>
    ev(
      `(()=>{const m=document.querySelector('.litegral-lock-modal');return m&&[m.querySelector('.litegral-lock-text').innerText,m.querySelector('input').value,m.querySelector('.litegral-lock-note').innerText,m.querySelector('button[type=submit]').disabled]})()`,
    );
  const go = async () => {
    await ev(`(document.querySelector('.litegral-lock-modal button[type=submit]').click(),1)`);
    await sleep(1800);
  };
  await ask('work');
  let d = await dlg();
  ok('dialog', d && /^Changes it and its nested tags in 4 notes\./.test(d[0]) && d[1] === 'work' && d[3], d);
  await type('12 !');
  d = await dlg();
  ok('bad name refused', d[3] && /letters/.test(d[2]), d);
  await ev(`(document.querySelector('.litegral-lock-modal input').select(),1)`);
  await type('job');
  d = await dlg();
  ok('says it merges', !d[3] && /already exists/.test(d[2]), d);
  await shot('rn1', { x: 0, y: 0, width: 1024, height: 800 });
  await go();
  await shot('rn2');
  const W = {
    Q1: F.Q1.replace('[work, "work/clients"', '[job, "job/clients"')
      .replace('😀 #work', '😀 #job')
      .replace('#Work/clients', '#job/clients')
      .replace('end #work.', 'end #job.'),
    Q2: F.Q2.replace('- work\n  - reading', '- job\n  - reading').replace('tag: work', 'tag: job'),
    Q3: F.Q3,
    Q4: '# Q4\n#job/planning\n',
    Q5: '---\ntags: work, other\n---\n# Q5\n',
    Q6: '# Q6\n#job unsaved words\n',
  };
  for (const n in W)
    ok(
      n + ' exact',
      disk(n) === W[n] ||
        disk(n)
          .replace(/# work\r/, '# job\r')
          .replace(/# work\r/, '') === W[n].replace(/# work\r/, '# job\r'),
      [disk(n), W[n]],
    );
  const st = () =>
    ev(
      `[${P}.tagList.current,document.querySelectorAll('.litegral-note-card').length,${P}.tagIcons.chosen.job||'',${P}.tagIcons.chosen.work||'',${P}.tagList.tags.has('work'),${V}.getViewData(),${V}.editor.getCursor().ch,document.querySelector('.notice')?.innerText]`,
    );
  let s = await st();
  r('state', s);
  ok(
    'list follows, icon moved, editor updated',
    s[0] === 'job' && s[1] === 5 && s[2] && !s[3] && !s[4] && s[5].includes('#job unsaved'),
    s,
  );
  await ev(`(document.querySelector('.litegral-undo').click(),1)`);
  await sleep(1800);
  ok('undo is exact', all() === base.replace('# Q6\n#work\n', '# Q6\n#work unsaved words\n'), all());
  s = await st();
  ok('undo list', s[0] === 'work' && s[3] && !s[2] && s[4], s);
  await ask('work');
  await type('Work/All stuff');
  await go();
  s = await st();
  ok('into itself', disk('Q4').includes('#Work/All-stuff/planning') && s[0] === 'work/all-stuff', [disk('Q4'), s]);
  ok('other notes untouched', others() === rest);
  const E = await ev(`(${P}.newNote(),1)`);
  await sleep(1000);
  const u = await ev(`${V}.file.path`);
  await ask('work/all-stuff');
  await type('Zed');
  await go();
  ok(
    'blank note renamed too',
    fs.existsSync(vault + u) && fs.readFileSync(vault + u, 'utf8') === '# \n\n#Work/Zed',
    fs.existsSync(vault + u) && fs.readFileSync(vault + u, 'utf8'),
  );
  await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Q3.md'))`);
  await sleep(2600);
  ok('and still goes away', !fs.existsSync(vault + u));
  await ev(
    `Promise.all([app.vault.create('W1.md','W1\\r\\nWindows body\\r\\n'),app.vault.create('W2.md','# W2\\r\\nOther\\u2028body\\r\\n')]).then(()=>1)`,
  );
  await ev(`(${P}.tagList.select(null),1)`);
  await sleep(1500);
  const w = await ev(
    `[...document.querySelectorAll('.litegral-note-card')].map(e=>e.innerText).filter(t=>/^W\\d/.test(t))`,
  );
  ok(
    'Windows line endings',
    w.length === 2 && w.some((t) => t.includes('Windows body')) && w.some((t) => /Other\s*body/.test(t)),
    w,
  );
  console.log(bad + ' failed');
});
