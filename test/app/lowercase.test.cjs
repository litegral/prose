const { run, sleep } = require('./lib.cjs');
run('qc', 45000, async (a) => {
  const { ev, r, P, V, shot, c } = a;
  let bad = 0;
  const ok = (n, v, x = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  };
  await ev(`app.vault.create('Z.md','# Zed Title\\n#work/clients Body Text\\n').then(()=>1)`);
  await sleep(1500);
  await ev(`(document.querySelector('[data-tag="work"]').click(),1)`);
  await sleep(500);
  await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Z.md'))`);
  await sleep(500);
  const S = () =>
    ev(
      `[getComputedStyle(document.querySelector('[data-tag="work"] .litegral-tag-name'),'::first-letter').textTransform,document.querySelector('.litegral-list-title').textContent].join()`,
    );
  const on = await S();
  await ev(`${P}.setOption('capitalTags',false)`);
  await sleep(400);
  const off = await S();
  await shot('caps', { x: 0, y: 0, width: 500, height: 420 });
  await ev(`${P}.setOption('capitalTags',true)`);
  await sleep(400);
  ok('capital switch', on === 'uppercase,Work' && off === 'none,work' && (await S()) === on, [on, off]);
  const tt = (s) =>
    ev(
      `(()=>{const e=document.querySelector(${JSON.stringify(s)});return e?getComputedStyle(e).textTransform:'missing'})()`,
    );
  ok(
    'lowercase is off at first',
    (await tt('.litegral-list-title')) === 'none' && !(await ev(`${P}.isOn('lowercase')`)),
  );
  await ev(`${P}.setOption('lowercase',true)`);
  await sleep(400);
  for (const s of [
    '.litegral-list-title',
    '.litegral-tag-name',
    '.mod-left-split .workspace-tab-header-inner-title',
    '.status-bar',
    '.litegral-note-date',
  ])
    ok('lower ' + s, (await tt(s)) === 'lowercase', await tt(s));
  ok('no capital first letter', !(await S()).startsWith('upper'));
  for (const s of [
    '.litegral-note-title',
    '.litegral-note-body',
    '.mod-root .workspace-tab-header-inner-title',
    '.cm-line',
  ])
    ok('kept ' + s, (await tt(s)) === 'none', await tt(s));
  await ev(
    `(document.querySelector('[data-tag="work"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:80,clientY:250})),1)`,
  );
  await sleep(300);
  ok('menu', (await tt('.menu-item-title')) === 'lowercase');
  await shot('lower');
  await ev(`([...document.querySelectorAll('.menu .menu-item')].find(e=>e.textContent.trim()==='Rename').click(),1)`);
  await sleep(400);
  ok(
    'dialog, but not the field',
    (await tt('.litegral-lock-title')) === 'lowercase' &&
      (await tt('.litegral-lock-form button')) === 'lowercase' &&
      (await tt('.litegral-lock-form input')) === 'none',
  );
  await shot('lower2');
  await ev(`(document.querySelector('.modal-bg').click(),1)`);
  await sleep(300);
  await ev(`(app.commands.executeCommandById('command-palette:open'),1)`);
  await sleep(400);
  ok('commands', (await tt('.suggestion-title > span')) === 'lowercase');
  await ev(`(document.querySelector('.modal-bg').click(),1)`);
  await sleep(300);
  await ev(`(app.commands.executeCommandById('switcher:open'),1)`);
  await sleep(400);
  await c.send('Input.insertText', { text: 'week' });
  await sleep(300);
  ok(
    'switcher keeps note names',
    (await tt('.suggestion-title')) === 'none' && (await tt('.suggestion-title > span')) === 'none',
  );
  await ev(`(document.querySelector('.modal-bg').click(),1)`);
  await sleep(300);
  await ev(`(app.setting.open(),app.setting.openTabById('hotkeys'),1)`);
  await sleep(1200);
  const st = () =>
    ev(
      `(()=>{const t=app.setting.activeTab.containerEl,g=s=>{const e=t.ownerDocument.querySelector(s);return e&&e.ownerDocument.defaultView.getComputedStyle(e).textTransform};return[g('.setting-item-name'),g('.vertical-tab-nav-item-title'),g('.setting-hotkey')].join()})()`,
    );
  ok('settings window', (await st()) === 'lowercase,lowercase,none', await st());
  await ev(`${P}.setOption('lowercase',false)`);
  ok('and off again', (await st()) === 'none,none,none', await st());
  console.log(bad + ' failed');
});
