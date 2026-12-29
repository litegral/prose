const { connect, sleep } = require('./cdp.cjs');
const fs = require('fs'),
  path = require('path');
setTimeout(() => {
  console.log('TIMEOUT');
  process.exit(1);
}, 115000);
const V = 'obs/vault/';
let bad = 0;
const ok = (n, v, x = '') => {
  if (!v) bad++;
  console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x);
};
const scan = (w) => {
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else {
        try {
          const b = fs.readFileSync(p);
          if (b.includes(w) || b.includes(Buffer.from(w, 'utf16le'))) hits.push(p);
        } catch {}
      }
    }
  };
  walk('obs');
  return hits;
};
(async () => {
  let c = await connect();
  const ready = async () => {
    for (
      let i = 0;
      i < 80 &&
      !(await c.ev(`!!(window.app?.workspace?.layoutReady&&app.plugins.plugins['prose-by-litegral'])`).catch(() => 0));
      i++
    )
      await sleep(250);
    await sleep(700);
  };
  await ready();
  const ev = (x) => c.ev(x);
  const P = `app.plugins.plugins['prose-by-litegral'].privateNotes`;
  const F = (n) => `app.vault.getFileByPath('${n}.md')`;
  const view = `app.workspace.getMostRecentLeaf().view`;
  const disk = (n) => fs.readFileSync(V + n + '.md', 'utf8');
  const until = async (x, t = 8000) => {
    const e = Date.now() + t;
    while (Date.now() < e) {
      if (await ev(x).catch(() => 0)) return true;
      await sleep(60);
    }
    return false;
  };
  const shot = async (n) =>
    fs.writeFileSync('lock-' + n + '.png', Buffer.from((await c.send('Page.captureScreenshot')).result.data, 'base64'));
  const type = (t) => c.send('Input.insertText', { text: t });
  const menu = async (n, t) =>
    ev(
      `(()=>{const m=new (require('obsidian').Menu)();app.workspace.trigger('file-menu',m,${F(n)},'file-explorer-context-menu',null);const i=m.items.find(i=>i.titleEl?.innerText===${JSON.stringify(t)}||i.dom?.innerText===${JSON.stringify(t)});if(!i)return m.items.map(i=>i.dom?.innerText).join('/');i.callback();return 1})()`,
    ).catch(async () =>
      ev(
        `(${t === 'Lock note' ? `${P}.lockNote(${F(n)})` : t === 'Remove lock' ? `${P}.removeLock(${F(n)})` : `${P}.lockAll()`},1)`,
      ),
    );
  const fill = async (sel, vals) => {
    await ev(
      `(()=>{const b=document.querySelector('${sel}');const i=[...b.querySelectorAll('input[type=password]')];${JSON.stringify(vals)}.forEach((v,k)=>i[k].value=v);b.querySelector('form').requestSubmit();return 1})()`,
    );
  };
  // a fake Windows Hello: same answer for the same challenge, no real prompt
  const fake = () =>
    ev(
      `(${P}.hello.create=${P}.hello.sign=async x=>{window.helloCalls=(window.helloCalls||0)+1;if(window.helloCancel){const e=new Error('x');e.canceled=true;throw e}return btoa('sig'+x+localStorage.fakeSalt)},${P}.hello.remove=async()=>{},localStorage.fakeSalt='s1',1)`,
    );
  await fake();
  fs.writeFileSync(
    V + 'Diary.md',
    '---\ncreated: 2024-03-02\n---\n# Diary\nPLAINOLD dear diary ünï 🎈\r\nline two #secretlabel\n',
  );
  await until(`!!${F('Diary')}`);
  const original = disk('Diary');
  await ev(`app.workspace.getLeaf().openFile(${F('Diary')})`);
  await sleep(500);
  // lock
  ok('menu', (await menu('Diary', 'Lock note')) == 1);
  ok('setup dialog', await until(`!!document.querySelector('.litegral-lock-modal input')`));
  await sleep(300);
  await shot('setup');
  await fill('.litegral-lock-modal', ['short', 'short']);
  await sleep(200);
  ok('short refused', (await ev(`document.querySelector('.litegral-lock-error').innerText`)).includes('8'));
  await fill('.litegral-lock-modal', ['correct horse', 'correct hors']);
  await sleep(200);
  ok('mismatch refused', (await ev(`document.querySelector('.litegral-lock-error').innerText`)).includes('match'));
  await fill('.litegral-lock-modal', ['correct horse', 'correct horse']);
  ok(
    'locked on screen',
    await until(`!!document.querySelector('.view-content.litegral-is-locked .litegral-lock input')`),
  );
  await sleep(500);
  ok('disk encrypted', !disk('Diary').includes('PLAINOLD') && disk('Diary').includes('prose-lock'));
  ok(
    'no lock property',
    !disk('Diary').includes('prose-lock: 1') &&
      disk('Diary').startsWith('---\ncreated: 2024-03-02\n---\nThis note is locked') &&
      !(await ev(`!!app.metadataCache.getFileCache(${F('Diary')})?.frontmatter?.['prose-lock']`)),
  );
  ok('created kept', disk('Diary').includes('created: 2024-03-02'));
  ok('dom has no text', !(await ev(`document.body.innerHTML.includes('PLAINOLD')`)));
  ok('keys dropped', await ev(`${P}.keys.size===0`));
  ok('tag gone from list', !(await ev(`document.querySelector('.litegral-tags')?.innerText.includes('secretlabel')`)));
  ok(
    'card says locked',
    await ev(
      `(()=>{const e=[...document.querySelectorAll('.litegral-note-card')].find(e=>e.innerText.includes('Diary'));return e.querySelectorAll('.litegral-censored-line').length===2&&!e.innerText.includes('PLAINOLD')})()`,
    ),
  );
  ok(
    'snapshots cleared',
    await ev(
      `(async()=>{const d=app.internalPlugins.plugins['file-recovery'].instance.db;return !(await d.getAll('backups')).some(b=>b.data.includes('PLAINOLD'))})()`,
    ),
  );
  await shot('screen');
  // undo must not bring text back; save must not touch the file
  const enc = disk('Diary');
  await ev(`(${view}.editor.undo(),${view}.save(),${view}.saveFrontmatter({a:1}),1)`);
  await sleep(600);
  ok('undo/save harmless', disk('Diary') === enc && !(await ev(`${view}.editor.getValue().includes('PLAINOLD')`)));
  ok('locking keeps the name', fs.existsSync(V + 'Diary.md') && !fs.existsSync(V + 'Untitled.md'));
  // wrong, then right
  await fill('.litegral-lock', ['nope nope']);
  ok(
    'hello on lock screen or already set',
    await until(
      `!!document.querySelector('.litegral-lock-hello')||document.querySelector('.litegral-lock .litegral-lock-toggle')?.innerText.includes('Windows Hello')`,
    ),
  );
  ok('wrong password', await until(`document.querySelector('.litegral-lock-error')?.innerText==='Wrong password.'`));
  await fill('.litegral-lock', ['correct horse']);
  ok('opens', await until(`${view}.getViewData().includes('PLAINOLD')`));
  ok(
    'exact text',
    (await ev(`${view}.lastSavedData`)).replace(/\r/g, '') === original.replace(/\r/g, ''),
    JSON.stringify([await ev(`${view}.lastSavedData`), original]),
  );
  await sleep(300);
  {
    const h = await ev(
      `[...document.querySelectorAll('.litegral-note-card')].find(e=>e.innerText.includes('Diary')).innerHTML`,
    );
    ok('unlocked card shows text', h.includes('PLAINOLD') && !h.includes('censored'), h);
  }
  await sleep(300);
  await shot('open');
  // type
  await ev(
    `(${view}.editor.focus(),${view}.editor.setCursor(${view}.editor.lastLine(),${view}.editor.getLine(${view}.editor.lastLine()).length),1)`,
  );
  await type('CANARYXYZ typed later');
  await sleep(3200);
  ok('typed is saved encrypted', disk('Diary') !== enc && !disk('Diary').includes('CANARY'));
  // typing then lock at once
  await type(' CANARYTWO');
  await ev(`${P}.lockAll()`);
  await sleep(500);
  {
    const h = await ev(
      `[...document.querySelectorAll('.litegral-note-card')].find(e=>e.innerText.includes('Diary')).innerHTML`,
    );
    ok('card censored again', !h.includes('PLAINOLD') && h.includes('censored'), h);
  }
  ok('locks after typing', await ev(`!!document.querySelector('.litegral-lock')`));
  // hello
  await ev(`${P}.unlock('correct horse')`);
  await ev(`(${P}.enableHello())`);
  await ev(`${P}.lockAll()`);
  await ev(`(${P}.keys.clear(),${view}.loadFileInternal(${view}.file,true),1)`);
  await sleep(400);
  ok('hello button', await ev(`!!document.querySelector('.litegral-lock-hello')`));
  await shot('hello');
  await ev(`(window.helloCancel=true,document.querySelector('.litegral-lock-hello').click(),1)`);
  await sleep(300);
  ok('hello cancel quiet', (await ev(`document.querySelector('.litegral-lock-error').innerText`)) === '');
  await ev(
    `(window.helloCancel=false,localStorage.fakeSalt='other',document.querySelector('.litegral-lock-hello').click(),1)`,
  );
  await sleep(400);
  ok(
    'hello mismatch explained',
    (await ev(`document.querySelector('.litegral-lock-error').innerText`)).includes('password'),
  );
  await ev(`(localStorage.fakeSalt='s1',document.querySelector('.litegral-lock-hello').click(),1)`);
  ok('hello opens with both edits', await until(`${view}.getViewData().includes('CANARYXYZ typed later CANARYTWO')`));
  // switching away saves and locks
  await ev(`(${view}.editor.setCursor(${view}.editor.lastLine(),0),1)`);
  await type(' CANARYTHREE');
  await ev(`app.workspace.getLeaf().openFile(${F('Groceries')})`);
  await sleep(2600);
  ok('key dropped after leaving', await ev(`${P}.keys.size===0`));
  ok('other note normal', !(await ev(`!!document.querySelector('.litegral-lock,.litegral-lock-now')`)));
  const g = disk('Groceries');
  await ev(`(${view}.editor.focus(),${view}.editor.replaceRange('zz',{line:1,ch:0}),1)`);
  await sleep(2600);
  ok('normal note saves readable', disk('Groceries') !== g && disk('Groceries').includes('zz'));
  await ev(`app.workspace.getLeaf().openFile(${F('Diary')})`);
  await sleep(500);
  ok('locked again', await ev(`!!document.querySelector('.litegral-lock')`));
  // old format, with the property
  {
    const o = disk('Diary');
    fs.writeFileSync(V + 'Diary.md', o.replace('---\n', '---\nprose-lock: 1\n'));
    await sleep(900);
    ok(
      'old format: lock screen',
      disk('Diary').includes('prose-lock: 1') && (await ev(`!!document.querySelector('.litegral-lock form')`)),
    );
    await fill('.litegral-lock', ['correct horse']);
    ok('old format opens', await until(`${view}.getViewData().includes('CANARYTHREE')`));
    const blob = disk('Diary');
    await ev(
      `(${view}.editor.focus(),${view}.editor.setCursor(${view}.editor.lastLine(),${view}.editor.getLine(${view}.editor.lastLine()).length),1)`,
    );
    await type('\nCANARYBLOB\n' + blob);
    await sleep(2700);
    ok(
      'pasted locked copy stays encrypted, property gone',
      !disk('Diary').includes('CANARY') && !disk('Diary').includes('prose-lock: 1'),
    );
    await ev(`(${view}.setViewData(${JSON.stringify(blob)},false),${view}.requestSave(),1)`);
    await sleep(2700);
    ok(
      'text that is only a locked copy is encrypted again',
      disk('Diary') !== blob && !disk('Diary').includes('prose-lock: 1'),
    );
    await ev(`(${view}.editor.undo(),${view}.requestSave(),1)`);
    await sleep(300);
    await ev(`(${view}.setViewData('# Diary\\nPLAINOLD CANARYTHREE',false),${view}.requestSave(),1)`);
    await sleep(2700);
    await ev(`${P}.lockAll()`);
    await sleep(400);
  }
  // change password
  await ev(`(${P}.changePassword(),1)`);
  await until(`!!document.querySelector('.litegral-lock-modal input')`);
  await fill('.litegral-lock-modal', ['correct horse', 'battery staple', 'battery staple']);
  await until(`!document.querySelector('.litegral-lock-modal')`);
  await sleep(600);
  await fill('.litegral-lock', ['correct horse']);
  await sleep(1300);
  ok('old password refused', await ev(`!!document.querySelector('.litegral-lock')`));
  // settings lost: the note alone is enough
  await ev(
    `(async()=>{const p=app.plugins.plugins['prose-by-litegral'];const d=await p.loadData();window.kept=d.privateKey;delete d.privateKey;await p.saveData(d);${P}.wrapped=null})()`,
  );
  await fill('.litegral-lock', ['battery staple']);
  ok('opens without settings', await until(`${view}.getViewData().includes('CANARYTHREE')`));
  await ev(
    `(async()=>{const p=app.plugins.plugins['prose-by-litegral'];await p.saveData({...(await p.loadData()),privateKey:window.kept})})()`,
  );
  // a failed save keeps the text and never writes it readable
  await ev(`(window.om=app.vault.modify,app.vault.modify=async()=>{throw new Error('disk full')},1)`);
  await ev(`(${view}.editor.focus(),1)`);
  await ev(`(${view}.editor.setCursor(${view}.editor.lastLine(),0),1)`);
  await type('CANARYFAIL ');
  await sleep(2700);
  await ev(`${P}.lockAll()`);
  ok('failed save keeps it open', await ev(`${view}.getViewData().includes('CANARYFAIL')`));
  await ev(`(app.vault.modify=window.om,document.querySelectorAll('.notice').forEach(n=>n.click()),1)`);
  await ev(`${P}.lockAll()`);
  ok('then locks', await ev(`!!document.querySelector('.litegral-lock')`));
  // turning the plugin off with it open
  await fill('.litegral-lock', ['battery staple']);
  await until(`${view}.getViewData().includes('CANARYFAIL')`);
  await ev(`(${view}.editor.setCursor(${view}.editor.lastLine(),0),1)`);
  await type('CANARYOFF ');
  await ev(`app.plugins.disablePlugin('prose-by-litegral')`);
  await sleep(1200);
  ok(
    'plugin off: encrypted text shown',
    (await ev(`${view}.getViewData()`)).includes('prose-lock') && !disk('Diary').includes('CANARY'),
  );
  await ev(`app.plugins.enablePlugin('prose-by-litegral')`);
  await sleep(1500);
  ok('plugin on: lock screen', await ev(`!!document.querySelector('.litegral-lock')`));
  await fake();
  // embed
  await ev(
    `(async()=>{await app.vault.create('Embeds.md','# Embeds\\n![[Diary]]\\n');const l=app.workspace.getLeaf('tab');await l.openFile(${F('Embeds')},{state:{mode:'preview'}})})()`,
  );
  ok('embed tile', await until(`!!document.querySelector('.litegral-lock-embed')`));
  await shot('embed');
  await ev(`app.workspace.getMostRecentLeaf().detach()`);
  await sleep(300);
  await ev(`app.changeTheme('moonstone')`);
  await sleep(400);
  await shot('light');
  await ev(`app.changeTheme('obsidian')`);
  // typing then quitting straight away
  await ev(`app.workspace.getLeaf().openFile(${F('Diary')})`);
  await sleep(300);
  await fill('.litegral-lock', ['battery staple']);
  await until(`${view}.getViewData().includes('CANARYOFF')`);
  await type('CANARYQUIT ');
  await sleep(150);
  c.send('Browser.close');
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      await fetch('http://127.0.0.1:9333/json');
    } catch {
      break;
    }
  }
  await sleep(2500);
  let h = scan('CANARY');
  ok('no private text anywhere on disk', h.length === 0, h);
  h = scan('correct horse').concat(scan('battery staple'));
  ok('no password on disk', h.length === 0, h);
  console.log('earlier readable text left in:', scan('PLAINOLD'));
  // restart
  require('child_process')
    .spawn(
      process.env.OBSIDIAN,
      ['--user-data-dir=' + path.resolve('obs/ud'), '--remote-debugging-port=' + process.env.PORT],
      { detached: true, stdio: 'ignore' },
    )
    .unref();
  await sleep(1500);
  c = await connect();
  await ready();
  ok('restart: locked note known', await until(`[...${P}.files].map(f=>f.path).join()==='Diary.md'`));
  ok('restart: locked', await until(`!!document.querySelector('.litegral-lock')`));
  await fill('.litegral-lock', ['battery staple']);
  ok('restart: opens', await until(`${view}.getViewData().includes('CANARYOFF')`));
  console.log('typed right before quitting kept:', await ev(`${view}.getViewData().includes('CANARYQUIT')`));
  await ev(`(${P}.removeLock(${F('Diary')}))`);
  await sleep(500);
  ok('remove lock', disk('Diary').includes('CANARYTHREE') && !disk('Diary').includes('prose-lock'));
  ok('no lock ui left', !(await ev(`!!document.querySelector('.litegral-lock,.litegral-lock-now')`)));
  console.log(bad + ' failed');
  c.send('Browser.close');
  await sleep(1200);
  process.exit();
})().catch((e) => {
  console.log('ERR', e);
  process.exit(1);
});
