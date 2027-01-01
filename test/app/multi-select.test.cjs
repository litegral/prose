// Several notes selected in the list: by mouse, by keyboard, their menu, and deleting them with one question.
const { run, sleep } = require('./lib.cjs');
run('ms', 100000, async ({ ev, c, P, shot }) => {
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const view = `app.workspace.getLeavesOfType('litegral-notes')[0].view`;
  await ev(`(async()=>{const cfg=app.vault.getConfig;app.vault.getConfig=function(k){return k==='trashOption'?'local':k==='deleteUnlinkedAttachments'?'ask':cfg.call(this,k)};await app.vault.createBinary('only.png',new Uint8Array([1]).buffer);await app.vault.createBinary('shared.png',new Uint8Array([1]).buffer);
    for(let i=1;i<=8;i++)await app.vault.create('M'+i+'.md','# M'+i+'\\n\\nText '+i+(i===3?' ![[only.png]] ![[shared.png]]':'')+(i===8?' [[M3]] ![[shared.png]]':'')+'\\n')})()`);
  await ev(`${P}.setNoteOrder('title')`); await sleep(1500);
  const point = (t) => ev(`(()=>{const e=[...document.querySelectorAll('.litegral-note-card')].find(e=>e.querySelector('.litegral-note-title').textContent==='${t}');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+30,r.y+12]})()`);
  const click = async (t, modifiers = 0, button = 'left') => {
    const [x, y] = await point(t);
    for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1, modifiers });
    await sleep(350);
  };
  const key = async (k, vk, modifiers = 0) => {
    for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, windowsVirtualKeyCode: vk, modifiers });
    await sleep(150);
  };
  const selected = () => ev(`[...document.querySelectorAll('.litegral-note-card.is-selected')].map(e=>e.querySelector('.litegral-note-title').textContent).join()`);
  const ring = () => ev(`getComputedStyle(document.activeElement).outlineStyle+document.activeElement.className.includes('litegral-note-card')`);
  const open = () => ev(`app.workspace.getActiveFile()?.basename`);
  const [ALT, CTRL, SHIFT] = [1, 2, 8];

  await click('M2'); await sleep(500);
  ok('a click opens and selects nothing', (await open()) === 'M2' && !(await selected()), [await open(), await selected()]);
  await c.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers: 8 });
  await click('M5', SHIFT);
  ok('without an outline', (await ring()) === 'nonetrue', await ring());
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
  ok('shift selects from the open note', (await selected()) === 'M2,M3,M4,M5', await selected());
  ok('and opens nothing', (await open()) === 'M2', await open());
  ok('no text is selected', !(await ev(`getSelection().toString()`)));
  await shot('selected');
  await click('M3', SHIFT);
  ok('shift again makes it smaller', (await selected()) === 'M2,M3', await selected());
  await click('M6', ALT);
  ok('alt adds one', (await selected()) === 'M2,M3,M6', await selected());
  await click('M8', SHIFT);
  ok('shift goes on from there', (await selected()) === 'M2,M3,M6,M7,M8', await selected());
  await click('M7', ALT);
  ok('alt removes one', (await selected()) === 'M2,M3,M6,M8', await selected());
  await key('Escape', 27);
  ok('esc clears', !(await selected()), await selected());

  // Keyboard.
  await click('M4', ALT);
  await key('ArrowDown', 40, SHIFT); await key('ArrowDown', 40, SHIFT);
  ok('shift and down', (await selected()) === 'M4,M5,M6', await selected());
  ok('the keyboard has its outline', (await ring()) === 'solidtrue', await ring());
  await key('ArrowUp', 38, SHIFT);
  ok('shift and up gives one back', (await selected()) === 'M4,M5', await selected());
  await key('ArrowUp', 38, SHIFT); await key('ArrowUp', 38, SHIFT);
  ok('past the start it grows the other way', (await selected()) === 'M3,M4', await selected());
  await key('a', 65, CTRL);
  ok('ctrl+a selects all', await ev(`${view}.selection.files.size===${view}.total&&${view}.total>8`));
  await ev(`(${P}.tagList.current=${P}.tagList.current,app.workspace.trigger('prose:tag-filter'),1)`);
  await sleep(200);
  await key('Escape', 27);

  // A card of a selected note that leaves the list takes its selection along.
  await click('M4', ALT); await click('M5', ALT);
  await ev(`app.vault.delete(app.vault.getFileByPath('M5.md'))`); await sleep(400);
  ok('a deleted note leaves the selection', await ev(`[...${view}.selection.files].map(f=>f.basename).join()==='M4'`));
  await key('Escape', 27);

  // The menu.
  const items = () => ev(`[...document.querySelectorAll('.menu .menu-item-title')].map(e=>e.textContent)`);
  const choose = async (t) => { await ev(`[...document.querySelectorAll('.menu .menu-item')].find(e=>e.querySelector('.menu-item-title')?.textContent==='${t}')?.click()`); await sleep(500); };
  await click('M2', ALT); await click('M4', SHIFT);
  await click('M3', 0, 'right');
  const list = await items();
  ok('one Delete, with the count', list.filter((t) => /^Delete/.test(t)).join() === 'Delete 3 notes', list);
  ok('move and pin', list.some((t) => /^Move/.test(t)) && list.includes('Pin to top'), list);
  await shot('menu');
  await choose('Pin to top');
  ok('pins them all', (await ev(`[...${P}.pins.paths].sort().join()`)) === 'M2.md,M3.md,M4.md', await ev(`[...${P}.pins.paths]`));
  ok('they stay selected', (await selected()) === 'M2,M3,M4', await selected());
  await click('M3', 0, 'right');
  ok('then offers Unpin', (await items()).includes('Unpin'), await items());
  await choose('Unpin');
  await click('M7', 0, 'right');
  ok('another card has its own menu', !(await selected()) && !(await items()).includes('Delete 3 notes'), await items());
  await ev(`document.querySelectorAll('.menu').forEach(m=>m.remove())`); await key('Escape', 27);

  // Deleting, with the key.
  await click('M2', ALT); await click('M4', SHIFT);
  await key('Delete', 46); await sleep(400);
  const text = await ev(`document.querySelector('.litegral-lock-modal')?.innerText`);
  ok('asks once, with what matters', /Delete 3 notes\?/.test(text) && /\.trash/.test(text) && /1 other note links to them/.test(text) && /1 attachment only they use/.test(text), text);
  ok('enter would delete', await ev(`document.activeElement.textContent==='Delete'`), await ev(`document.activeElement.outerHTML`));
  ok('nothing is gone yet', await ev(`!!app.vault.getFileByPath('M2.md')`));
  await shot('delete');
  await key('Escape', 27); await sleep(300);
  ok('esc cancels and keeps them selected', (await selected()) === 'M2,M3,M4' && await ev(`!!app.vault.getFileByPath('M2.md')`), await selected());
  await key('Delete', 46); await sleep(400);
  await ev(`(document.querySelector('.litegral-delete-check input').click(),document.querySelector('.litegral-lock-modal .mod-warning').click(),1)`); await sleep(1500);
  ok('all are gone, with their attachment', await ev(`['M2.md','M3.md','M4.md','only.png'].every(p=>!app.vault.getFileByPath(p))`));
  ok('the rest stays', await ev(`['M1.md','M6.md','M7.md','M8.md','shared.png'].every(p=>app.vault.getFileByPath(p))`));
  ok('they are in the trash', await ev(`app.vault.adapter.exists('.trash/M2.md')`));
  ok('the keyboard goes on from there', (await ev(`document.activeElement.querySelector?.('.litegral-note-title')?.textContent`)) === 'M6', await ev(`document.activeElement.className`));

  // The list fades at its ends, and a note reached by keyboard is clear of that.
  await ev(`(async()=>{for(let i=10;i<40;i++)await app.vault.create('N'+i+'.md','# N'+i+'\\n\\nText')})()`); await sleep(900);
  const fade = async (top) => { await ev(`(${view}.contentEl.scrollTop=${top},1)`); await sleep(250); return ev(`['--litegral-fade-top','--litegral-fade-bottom'].map(p=>parseFloat(getComputedStyle(${view}.contentEl).getPropertyValue(p))).join()`); };
  const ends = [await fade(0), await fade(300), await fade(999999)];
  ok('the list fades where there is more', ends.join('|') === '0,16|16,16|16,0', ends);
  await fade(300); await shot('list-fade'); await fade(0);
  await click('M6', ALT); for (let i = 0; i < 12; i++) await key('ArrowDown', 40);
  ok('the keyboard stays clear of the fade', await ev(`(()=>{const a=document.activeElement.getBoundingClientRect(),l=${view}.contentEl.getBoundingClientRect();return document.activeElement.matches('.litegral-note-card')&&a.top>=l.top+15&&a.bottom<=l.bottom-15})()`), await ev(`(()=>{const a=document.activeElement.getBoundingClientRect(),l=${view}.contentEl.getBoundingClientRect();return [document.activeElement.className,a.top,a.bottom,l.top,l.bottom]})()`));
  await key('Escape', 27);
  await click('M6', CTRL); await sleep(500);
  ok('ctrl still opens a new tab', !(await selected()) && (await open()) === 'M6' && await ev(`app.workspace.getLeavesOfType('markdown').length>1||document.querySelectorAll('.mod-root .workspace-tab-header').length>1`));
  ok('no errors', !(await ev(`ERR.filter(e=>/prose/i.test(e))`)).length, await ev('ERR'));
});
