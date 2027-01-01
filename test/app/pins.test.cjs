// Pinned notes stay on top, in every order, and through renames. Cards follow the text while it is typed.
const { run, sleep } = require('./lib.cjs');
run('pi', 90000, async ({ ev, c, P, shot, vault, r }) => {
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const names = () => ev(`[...document.querySelectorAll('.litegral-note-card')].map(e=>e.querySelector('.litegral-note-title').textContent)`);
  const pinned = () => ev(`[...document.querySelectorAll('.litegral-note-card')].filter(e=>e.querySelector('.litegral-note-pin').offsetParent).map(e=>e.querySelector('.litegral-note-title').textContent)`);
  const saved = async () => { await sleep(300); return ev(`${P}.saving?.then(()=>${P}.loadData()).then(d=>d.pinned)`); };
  await ev(`(async()=>{await app.vault.createFolder('Box');for(const [p,t] of [['Box/First','# First\\n\\nOne #work\\n'],['Second','# Second\\n\\nTwo\\n'],['Third','# Third\\n\\nThree #work\\n']])await app.vault.create(p+'.md',t)})()`);
  await sleep(900);
  const before = await names();
  // From the menu of a card.
  const menu = async (title, name) => {
    await ev(`(()=>{const e=[...document.querySelectorAll('.litegral-note-card')].find(e=>e.querySelector('.litegral-note-title').textContent==='${title}');const r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.x+20,clientY:r.y+10}))})()`);
    await sleep(250);
    const found = await ev(`(()=>{const i=[...document.querySelectorAll('.menu .menu-item')].find(e=>e.querySelector('.menu-item-title')?.textContent==='${name}');i?.click();return !!i})()`);
    await sleep(350);
    return found;
  };
  ok('no pins at first', !(await pinned()).length);
  ok('the menu pins', await menu('First', 'Pin to top'));
  ok('the pinned note is on top with a pin', (await names())[0] === 'First' && (await pinned()).join() === 'First', await names());
  ok('and is saved', (await saved())?.join() === 'Box/First.md', await saved());
  await shot('pinned');
  for (const order of ['title', 'edited', 'created']) {
    await ev(`${P}.setNoteOrder('${order}')`); await sleep(200);
    ok('on top by ' + order, (await names())[0] === 'First', await names());
  }
  await ev(`app.fileManager.renameFile(app.vault.getFolderByPath('Box'),'Crate')`); await sleep(400);
  ok('stays pinned when its folder is renamed', (await saved())?.join() === 'Crate/First.md' && (await names())[0] === 'First', await saved());
  // Another device pinned a note too.
  await ev(`(async()=>{const d=await ${P}.loadData();await ${P}.saveData({...d,pinned:[...d.pinned,'Second.md']});await ${P}.onExternalSettingsChange()})()`); await sleep(300);
  ok('pins from sync show', (await pinned()).sort().join() === 'First,Second', await pinned());
  ok('the menu unpins', await menu('First', 'Unpin'));
  ok('and only that one', (await saved())?.join() === 'Second.md' && (await pinned()).join() === 'Second', await saved());
  await ev(`app.vault.delete(app.vault.getFileByPath('Second.md'))`); await sleep(400);
  ok('a deleted note is forgotten', (await saved())?.length === 0, await saved());
  ok('the order is the old one again', (await names()).join() === before.filter((n) => n !== 'Second').join(), [before, await names()]);

  // Typing. The card has to change with the text, long before the note is saved.
  await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Third.md')).then(()=>{const e=app.workspace.activeEditor.editor;e.focus();e.setCursor(2,5)})`); await sleep(700);
  await ev(`(window.LATE=[],window.SEEN=[],window.SAVES=0,app.vault.on('modify',()=>SAVES++),app.workspace.on('editor-change',(e)=>{const t=performance.now(),want=e.getLine(2).slice(0,24).replace(/ #.*/,'');requestAnimationFrame(()=>setTimeout(()=>{const card=[...document.querySelectorAll('.litegral-note-card')].find(x=>x.classList.contains('is-active')),b=card.querySelector('.litegral-note-body').textContent;if(!b.startsWith(want.trim()))LATE.push([want,b]);SEEN.push(Math.round(performance.now()-t))}))}),1)`);
  for (const letter of ' and then some more') { await c.send('Input.insertText', { text: letter }); await sleep(40); }
  ok('each letter is on the card in the next frame', await ev(`SEEN.length===19&&!LATE.length`), await ev(`[SEEN.length,LATE]`));
  r('ms from key to card', await ev(`[Math.max(...SEEN),SAVES]`));
  // While it is saved, the card must never go back to an older text.
  await ev(`(window.BACK=[],window.LAST=0,window.MO=new MutationObserver(()=>{const n=document.querySelector('.litegral-note-card.is-active .litegral-note-body').textContent.length;if(n<LAST)BACK.push([LAST,n]);LAST=n}),MO.observe(document.querySelector('.litegral-notes-list'),{subtree:true,childList:true,characterData:true}),1)`);
  for (let i = 0; i < 60; i++) { await c.send('Input.insertText', { text: 'y' }); await sleep(70); }
  await sleep(200);
  ok('saving never brings back older text', await ev(`SAVES>0&&!BACK.length`), await ev(`[SAVES,BACK]`));
  ok('its tag keeps its label', await ev(`document.querySelector('.litegral-note-card.is-active .litegral-note-tag')?.textContent==='work'`));
  // The first line goes to the title, not to the body.
  await ev(`(MO.disconnect(),window.TWICE=[],app.workspace.activeEditor.editor.setCursor(0,7),app.workspace.on('editor-change',()=>requestAnimationFrame(()=>setTimeout(()=>{const k=document.querySelector('.litegral-note-card.is-active');if(k.querySelector('.litegral-note-body').textContent.includes('Third'))TWICE.push(k.innerText)}))),1)`);
  for (const letter of ' one') { await c.send('Input.insertText', { text: letter }); await sleep(60); }
  ok('the title follows too, and is not in the body', (await names()).includes('Third one') && !(await ev('TWICE')).length, [await names(), await ev('TWICE')]);
  // A change from outside wins once the note is saved.
  await sleep(2600);
  require('fs').writeFileSync(vault + (await ev(`app.workspace.getActiveFile().path`)), '# Third one\n\nChanged elsewhere\n'); await sleep(1500);
  ok('a change from outside shows', await ev(`document.querySelector('.litegral-note-card.is-active .litegral-note-body').textContent`) === 'Changed elsewhere');

  // The focus mode command.
  ok('it has no shortcut of its own', await ev(`!app.commands.commands['prose-by-litegral:focus-mode'].hotkeys?.length`));
  const sides = () => ev(`[app.workspace.leftSplit.collapsed,app.workspace.rightSplit.collapsed,document.body.hasClass('litegral-focus')].join()`);
  await ev(`(${P}.features.find(([k])=>k==='focusMode')[1].cursor=()=>null,addEventListener('blur',(e)=>{if(e.target===window)e.stopImmediatePropagation()},true),app.workspace.leftSplit.expand(),app.workspace.rightSplit.collapse(),app.workspace.activeEditor.editor.focus(),1)`); await sleep(400);
  const press = async () => { await ev(`app.commands.executeCommandById('prose-by-litegral:focus-mode')`); await sleep(500); };
  await press();
  ok('the command closes the sidebar and starts focus mode', (await sides()) === 'true,true,true', await sides());
  await shot('focus');
  await press();
  ok('and brings only that sidebar back', (await sides()) === 'false,true,false', await sides());
  await press();
  await ev(`(document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,movementX:30})),1)`); await sleep(200);
  ok('the mouse shows the rest, the sidebar stays closed', (await sides()) === 'true,true,false', await sides());
  await press();
  ok('the command still brings it back', (await sides()) === 'false,true,false', await sides());
  await ev(`(app.workspace.leftSplit.collapse(),1)`); await sleep(400);
  await press();
  ok('with no sidebar open it starts at once', (await sides()) === 'true,true,true', await sides());
  await press();
  ok('and ends', (await sides()) === 'true,true,false', await sides());
  await ev(`${P}.setOption('focusMode',false)`); await sleep(200);
  ok('no command while the feature is off', await ev(`!app.commands.commands['prose-by-litegral:focus-mode']`));
});
