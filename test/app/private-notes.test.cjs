const { run, sleep, fs } = require('./lib.cjs');
run('fa', 85000, async (a) => {
  const { ev, r, P, V, vault, shot } = a;
  const N = P + '.privateNotes';
  const disk = (n) => fs.readFileSync(vault + n + '.md', 'utf8');
  let bad = 0;
  const ok = (n, v, x = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  };
  const type = (t) => a.c.send('Input.insertText', { text: t });
  const vis = () =>
    ev(
      `(()=>{const o=[];app.workspace.iterateAllLeaves(l=>{if(['canvas','markdown'].includes(l.view.getViewType())&&/PRIVSECRET|TYPEDNOW/.test(l.view.containerEl.innerHTML))o.push(l.view.file?.name)});return o.join()})()`,
    );
  await ev(
    `(async()=>{${N}.hello.supported=async()=>false;await app.internalPlugins.plugins.canvas.enable(true);${N}.setUp()})()`,
  );
  await sleep(600);
  await ev(
    `(()=>{const f=document.querySelector('.litegral-lock-modal form');f.querySelectorAll('input[type=password]').forEach(i=>i.value='some password');f.requestSubmit()})()`,
  );
  await sleep(1000);
  const unl = () => ev(`(async()=>{await ${N}.unlock('some password');await ${N}.reveal(${V})})()`);
  const lock = (n) =>
    ev(`(async()=>{await ${N}.unlock('some password');await ${N}.lockNote(app.vault.getFileByPath('${n}.md'))})()`);
  const open = (n) => ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('${n}.md')).then(()=>1)`);
  const mk = async (n, t) => {
    await ev(`app.vault.create('${n}.md',${JSON.stringify(t)}).then(()=>1)`);
    await sleep(250);
    await lock(n);
    await sleep(400);
  };
  await ev(`app.vault.create('Priv.md','# Priv\\nPRIVSECRET one\\n').then(()=>1)`);
  fs.writeFileSync(
    vault + 'Board.canvas',
    JSON.stringify({
      nodes: [{ id: 'a1', type: 'file', file: 'Priv.md', x: 0, y: 0, width: 420, height: 300 }],
      edges: [],
    }),
  );
  fs.writeFileSync(vault + 'Host.md', '# Host\n![[Priv]]\n');
  await sleep(700);
  await ev(
    `(async()=>{await app.workspace.getLeaf().openFile(app.vault.getFileByPath('Board.canvas'));const l=app.workspace.getLeaf('split');await l.openFile(app.vault.getFileByPath('Host.md'),{state:{mode:'source'}});window.PL=app.workspace.getLeaf('split');await PL.openFile(app.vault.getFileByPath('Priv.md'));await new Promise(r=>setTimeout(r,800));window.cv=app.workspace.getLeavesOfType('canvas')[0].view.canvas;window.nd=[...cv.nodes.values()][0];cv.selectOnly(nd);nd.startEditing();await new Promise(r=>setTimeout(r,500));window.cm=nd.child.editMode?.cm;cm.dispatch({changes:{from:cm.state.doc.length,insert:'CARDFIRST'},userEvent:'input.type'})})()`,
  );
  await lock('Priv');
  await sleep(800);
  ok('edit in an open card is kept when locking', !/PRIVSECRET|CARDFIRST/.test(disk('Priv')));
  ok('card shows locked after locking', (await vis()) === '', await vis());
  ok('card editor closed', await ev(`!nd.child.editMode`));
  await ev(`(async()=>{await ${N}.unlock('some password');await ${N}.reveal(PL.view)})()`);
  await sleep(400);
  ok(
    'card edit is in the note',
    await ev(`PL.view.getViewData().includes('CARDFIRST')`),
    await ev('PL.view.getViewData()'),
  );
  await ev(`(nd.startEditing(),1)`);
  await sleep(500);
  ok('card cannot be edited', await ev(`!nd.child.editMode`));
  await ev(`(PL.view.editor.focus(),PL.view.editor.setCursor(1,0),1)`);
  await type('TYPEDNOW ');
  let plain = false;
  for (let i = 0; i < 45; i++) {
    if (/PRIVSECRET|TYPEDNOW/.test(disk('Priv'))) plain = true;
    await sleep(100);
  }
  ok('never readable on disk', !plain);
  r(
    'state',
    await ev(
      `[PL.view.file?.path,PL.view.litegralPrivate?.open,PL.view.getViewData(),PL.view.getMode(),PL.view.containerEl.innerText.slice(0,80),${N}.keys.size,PL.view.containerEl.isConnected]`,
    ),
  );
  ok('typed text only in its own tab', (await vis()) === 'Priv.md', await vis());
  await ev(`nd.child.save('LEAK PRIVSECRET',true).catch(()=>{})`);
  await sleep(400);
  ok('a forced card save is refused', !/LEAK/.test(disk('Priv')));
  await ev(`${N}.lockAll()`);
  await sleep(700);
  ok('nothing visible after lock', (await vis()) === '', await vis());
  ok('canvas still fine', await ev(`(cv.deselectAll(),nd.child.showPreview(),true)`));
  await ev(`app.vault.create('Plain.md','# Plain\\nhi\\n').then(()=>1)`);
  ok(
    'normal cards still edit and save',
    await ev(
      `(async()=>{const n=cv.createFileNode({file:app.vault.getFileByPath('Plain.md'),pos:{x:500,y:0},size:{width:300,height:300}});cv.zoomToFit();await new Promise(r=>setTimeout(r,1500));cv.selectOnly(n);n.startEditing();await new Promise(r=>setTimeout(r,500));const m=n.child.editMode.cm;m.dispatch({changes:{from:m.state.doc.length,insert:'NEWTEXT'},userEvent:'input.type'});await new Promise(r=>setTimeout(r,2600));return (await app.vault.adapter.read('Plain.md')).includes('NEWTEXT')})()`,
    ),
  );
  await ev(`(PL.detach(),1)`);
  // added text
  await mk('App', '# App\nAPPSECRET\n');
  await ev(`app.vault.append(app.vault.getFileByPath('App.md'),'\\nadded by sync\\n')`);
  await sleep(500);
  await open('App');
  await sleep(400);
  ok('lock screen despite added text', await ev(`!!document.querySelector('.litegral-lock form')`));
  await unl();
  await sleep(400);
  ok(
    'added text joins the note',
    (await ev(`${V}.getViewData()`)) === '# App\nAPPSECRET\n\nadded by sync\n',
    await ev(`${V}.getViewData()`),
  );
  await sleep(2800);
  ok('and is encrypted', !/added by sync|APPSECRET/.test(disk('App')), disk('App').slice(-60));
  ok(
    'notice not repeated, text stable',
    (await ev(`(async()=>${N}.peek(await app.vault.read(${V}.file)))()`)) === '# App\nAPPSECRET\n\nadded by sync\n',
  );
  // merge conflict
  await mk('Conf', '# Conf\nversion one\n');
  const one = disk('Conf');
  const two = await ev(
    `(async()=>{await ${N}.unlock('some password');return ${N}.encrypt('# Conf\\nversion two\\n')})()`,
  );
  const line = (s) => /^\{.*\}$/m.exec(s)[0];
  fs.writeFileSync(
    vault + 'Conf.md',
    one.replace(line(one), () => `<<<<<<< HEAD\n${line(one)}\n=======\n${line(two)}\n>>>>>>> phone`),
  );
  await sleep(600);
  await open('Conf');
  await unl();
  await sleep(500);
  {
    const t = await ev(`${V}.getViewData()`);
    ok('both conflict versions kept', /version one/.test(t) && /version two/.test(t), t);
  }
  await sleep(2600);
  ok('conflict saved as one locked note', !/<<<<|version/.test(disk('Conf')));
  await ev(`${N}.lockAll()`);
  await sleep(400);
  fs.writeFileSync(vault + 'Huge.md', one.replace(/"iterations":\d+/, '"iterations":4000000000'));
  fs.writeFileSync(vault + 'Dam.md', one.replace(/"data":"......../, '"data":"AAAAAAAA'));
  fs.writeFileSync(vault + 'Quote.md', '# About\n\n' + one);
  await sleep(600);
  await open('Huge');
  await sleep(400);
  ok(
    'tampered note refused at once',
    (await ev(`document.querySelector('.litegral-lock')?.innerText||''`)).includes('cannot be opened'),
  );
  await open('Quote');
  await sleep(400);
  ok('quoting note is a normal note', await ev(`!document.querySelector('.litegral-lock')`));
  // password change with extras, popout idle
  await ev(`app.vault.append(app.vault.getFileByPath('App.md'),'\\nmore\\n')`);
  await sleep(300);
  await ev(`(${N}.changePassword(),1)`);
  await sleep(500);
  await ev(
    `(()=>{const f=document.querySelector('.litegral-lock-modal form');const v=['some password','other password','other password'];f.querySelectorAll('input[type=password]').forEach((i,k)=>i.value=v[k]);f.requestSubmit()})()`,
  );
  await sleep(2500);
  ok('password change keeps added text', /more\n$/.test(disk('App')));
  ok(
    'new password in the note',
    await ev(
      `(async()=>{const w=(await ${P}.loadData()).privateKey.salt;return (await app.vault.read(app.vault.getFileByPath('App.md'))).includes(w)})()`,
    ),
  );
  ok(
    'window: stays open while typing there',
    await ev(
      `(async()=>{const l=app.workspace.openPopoutLeaf();await l.openFile(app.vault.getFileByPath('Conf.md'));await new Promise(r=>setTimeout(r,900));await ${N}.unlock('other password');await ${N}.reveal(l.view);${N}.lastUse=1;const d=l.view.containerEl.ownerDocument;d.dispatchEvent(new d.defaultView.KeyboardEvent('keydown',{key:'a',bubbles:true}));const x=Date.now()-${N}.lastUse<2000&&d!==document;l.detach();return x})()`,
    ),
  );
  console.log(bad + ' failed');
});
