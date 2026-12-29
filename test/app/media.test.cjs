const { run, sleep, fs } = require('./lib.cjs');
run('md', 100000, async (a) => {
  const { ev, P, vault, shot } = a;
  const M = `${P}.features.find(([k])=>k==='media')[1]`;
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const until = async (x) => { for (let i = 0; i < 30; i++) { if (await ev(x)) return true; await sleep(150); } return false; };
  // Pictures of several shapes, or real ones from a folder to look at.
  const real = process.env.PICTURES;
  if (real) for (const f of [`The slow way.pdf`]) fs.copyFileSync(`${real}/${f}`, `${vault}Ticket.pdf`);
  if (real) for (const f of fs.readdirSync(real).filter((n) => /\.jpg$/.test(n))) fs.copyFileSync(`${real}/${f}`, vault + f);
  await ev(`(async()=>{
    ${P}.privateNotes.hello.supported=async()=>false;
    const make=async(n,w,h,c)=>{const k=new OffscreenCanvas(w,h),g=k.getContext('2d');g.fillStyle=c;g.fillRect(0,0,w,h);await app.vault.createBinary(n,await (await k.convertToBlob({type:'image/png'})).arrayBuffer())};
    await make('IMG_1.png',1600,900,'#557');await make('IMG_2.png',500,900,'#755');await make('IMG_3.png',800,800,'#575');await make('Secret.png',700,500,'#a33');await make('Lonely.png',400,300,'#aa3');await make('Board.png',900,300,'#3aa');
    await app.vault.createBinary('Broken.png',new Uint8Array([1,2,3]).buffer);
    if(!app.vault.getFileByPath('Ticket.pdf'))await app.vault.createBinary('Ticket.pdf',new Uint8Array([1]).buffer);await app.vault.createBinary('Rain.mp3',new Uint8Array([1]).buffer);await app.vault.create('Data.csv','a,b');
    await app.vault.create('The night train.md','# The night train\\nText here\\n\\n![[IMG_1.png]]\\n![](IMG_2.png)\\n[[Ticket.pdf]]\\n');
    await app.vault.create('Café.md','# Café\\n![[IMG_1.png]] ![[IMG_3.png]] ![[Rain.mp3]]\\n');
    await app.vault.create('Plan.canvas',JSON.stringify({nodes:[{id:'a',type:'file',file:'Board.png',x:0,y:0,width:9,height:9}],edges:[]}));
    await app.vault.create('Diary.md','# Diary\\nQUOKKA ![[Secret.png]]\\n');
    await app.workspace.getLeaf().openFile(app.vault.getFileByPath('The night train.md'));
  })()`);
  await sleep(1500);
  const names = () => ev(`(${M}.tiles??[]).map(t=>t.item.file.name).filter(n=>!/jpg$|^[ab]\\.png$/.test(n)).sort().join()`);
  const click = (s) => ev(`(document.querySelector('${s}').click(),1)`);
  const settled = () => until(`${M}.files&&!${M}.adding&&${M}.tiles?.length===Math.min(40,${M}.shown.length)`);

  ok('button', await ev(`!!document.querySelector('.workspace-sidedock-vault-profile > .litegral-media-button')`));
  // Where the window can be dragged, the system takes the clicks, and Obsidian never sees them.
  const under = await ev(`(()=>{const r=document.querySelector('.litegral-media-button').getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return [...document.querySelectorAll('*')].filter(e=>{const q=e.getBoundingClientRect();return getComputedStyle(e).webkitAppRegion==='drag'&&q.left<x&&q.right>x&&q.top<y&&q.bottom>y}).map(e=>e.className)})()`);
  ok('clicks reach the button', !under.length, under);
  await ev(`(()=>{const e=app.workspace.activeEditor.editor;e.focus();e.setCursor(1,4)})()`);
  const row = { x: 0, y: (await ev('innerHeight')) - 44, width: 175, height: 44 };
  // The real mouse can end a hover at any moment, so it is held by the developer tools.
  const send = async (method, params = {}) => (await a.c.send(method, params)).result;
  await send('DOM.enable'); await send('CSS.enable');
  const { root } = await send('DOM.getDocument');
  const hover = async (selectors, n) => {
    const ids = [];
    for (const s of selectors) ids.push((await send('DOM.querySelector', { nodeId: root.nodeId, selector: s })).nodeId);
    for (const nodeId of ids) await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
    await sleep(300); await shot(n, row);
    const seen = await ev(`[...document.querySelectorAll('.workspace-sidedock-vault-profile :is(.workspace-drawer-vault-name,.workspace-drawer-vault-switcher-icon,.clickable-icon)')].filter(e=>e.getBoundingClientRect().width&&getComputedStyle(e.closest('.workspace-drawer-vault-actions')??e).opacity==='1').length`);
    for (const nodeId of ids) await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
    return seen;
  };
  const line = '.workspace-sidedock-vault-profile';
  const [bx, by] = await ev(`(()=>{const r=document.querySelector('.litegral-media-button').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  for (let i = 0; i < 5 && !(await ev(`!!document.querySelector('.tooltip')`)); i++) { // it comes after a moment of rest, and the real mouse can end that
    await a.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: bx, y: by - 200, button: 'none' }); await sleep(100);
    await a.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: bx, y: by, button: 'none' }); await until(`!!document.querySelector('.tooltip')`, 1500);
  }
  const tip = await ev(`(()=>{const t=document.querySelector('.tooltip')?.getBoundingClientRect(),b=document.querySelector('.litegral-media-button').getBoundingClientRect();return t&&[t.bottom,b.top,[...document.querySelectorAll('.workspace-drawer-vault-actions .clickable-icon')].map(e=>e.dataset.tooltipPosition)]})()`);
  ok('tooltip above the button', tip && tip[0] <= tip[1] + 1, tip); await shot('tip', { x: 0, y: row.y - 60, width: 260, height: 104 });
  await a.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 400, button: 'none' }); await until(`!document.querySelector('.workspace-sidedock-vault-profile').matches(':hover')&&!document.querySelector('.tooltip')`);
  ok('row at rest: name and media', (await hover([], 'row-rest')) === 2);
  ok('row on hover: also the gear', (await hover([line, `${line} .workspace-drawer-vault-switcher`], 'row-name')) === 3);
  await hover([line, `${line} .workspace-drawer-vault-actions .clickable-icon:last-child`], 'row-gear'); await hover([line, '.litegral-media-button'], 'row-media');
  await click('.litegral-media-button');
  await settled();
  const all = 'Board.png,Broken.png,Data.csv,IMG_1.png,IMG_2.png,IMG_3.png,Lonely.png,Rain.mp3,Secret.png,Ticket.pdf';
  ok('no tooltip over the gallery', !(await ev(`[...document.querySelectorAll('.litegral-media,.litegral-media *')].filter(e=>e.hasAttribute('aria-label')&&!e.matches('.clickable-icon,.litegral-media-copy')).map(e=>e.className).join()`)));
  ok('shows every file but notes', (await names()) === all, await names());
  ok('a broken picture is a card', await ev(`${M}.tiles.find(t=>t.item.file.name==='Broken.png').el.hasClass('is-card')`));
  ok('natural shapes', await ev(`Math.abs(${M}.tiles.find(t=>t.item.file.name==='IMG_1.png').ratio-16/9)<.01`));
  ok('no overlap', await ev(`(()=>{const r=${M}.tiles.map(t=>t.el.getBoundingClientRect());return r.every((a,i)=>r.every((b,j)=>i>=j||a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1))})()`));
  const area = await ev(`(()=>{const g=document.querySelector('.litegral-media').getBoundingClientRect(),l=app.workspace.leftSplit.containerEl.getBoundingClientRect(),r=app.workspace.rootSplit.containerEl.getBoundingClientRect(),b=document.querySelector('.litegral-media-button').getBoundingClientRect(),x=document.querySelector('.litegral-media-close').getBoundingClientRect();return {l:g.left-l.left,r:g.right-r.right,button:b.right<=g.left,close:document.elementFromPoint(x.left+x.width/2,x.top+x.height/2)?.closest('.litegral-media-close')!=null}})()`);
  ok('covers the list and the note, not the sidebar', Math.abs(area.l) <= 1 && Math.abs(area.r) <= 1 && area.button && area.close, area);
  await shot('media');

  const find = async (q) => { await ev(`(()=>{const i=document.querySelector('.litegral-media-search input');i.value=${JSON.stringify(q)};i.dispatchEvent(new Event('input'));return 1})()`); await sleep(250); await settled(); return names(); };
  ok('search by note', (await find('night')) === 'IMG_1.png,IMG_2.png,Ticket.pdf', await names());
  ok('search without accents', (await find('cafe img')) === 'IMG_1.png,IMG_3.png', await names());
  ok('search by canvas', (await find('plan')) === 'Board.png', await names());
  ok('nothing found', (await find('zzzz')) === '' && (await ev(`document.querySelector('.litegral-media-empty').innerText.trim()`)) === 'Nothing found');
  const esc = () => ev(`(document.querySelector('.litegral-media').contains(document.activeElement)||document.querySelector('.litegral-media-search input').focus(),document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})),1)`);
  await esc(); await sleep(200); await settled();
  ok('Escape empties the search', (await names()) === all);
  await ev(`(${M}.kind='unused',${M}.draw(true),1)`); await settled();
  ok('not in any note', (await names()) === 'Broken.png,Data.csv,Lonely.png', await names());
  await ev(`(${M}.kind='all',${M}.draw(true),1)`); await settled();

  // PDFs show their first page, once they are near the screen
  const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 420]/Contents 5 0 R>>endobj\n4 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 420]>>endobj\n5 0 obj<</Length 33>>stream\n1 0 0 rg 40 200 200 180 re f     \nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
  await ev(`(async()=>{await app.vault.createFolder('Pdfs');const b=new TextEncoder().encode(${JSON.stringify(pdf)}).buffer;for(let i=10;i<70;i++)await app.vault.createBinary('Pdfs/P'+i+'.pdf',b.slice(0));await app.vault.createBinary('Pdfs/Bad.pdf',new Uint8Array([1,2]).buffer)})()`);
  await sleep(700); await ev(`(()=>{const m=${M};m.kind='pdf';m.draw(true);return 1})()`); await settled();
  const pages = () => ev(`document.querySelectorAll('.litegral-media-tile.has-page').length`);
  ok('pdf: first page', await until(`document.querySelectorAll('.litegral-media-tile.has-page').length>5`)); await sleep(1500);
  const near = await pages(); ok('pdf: only those near the screen', near > 5 && near < 40, near);
  ok('pdf: pages', await ev(`/2 pages/.test(document.querySelector('.has-page .litegral-media-card-type').textContent)`));
  ok('pdf: it is the page', await ev(`(async()=>{const i=document.querySelector('.litegral-media-page img');await i.decode();const c=createEl('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const x=c.getContext('2d');x.drawImage(i,0,0);const a=x.getImageData(200,200,1,1).data,b=x.getImageData(10,10,1,1).data;return a[0]>200&&a[1]<60&&b[1]>240})()`));
  for (let i = 0; i < 6; i++) { await ev(`(${M}.scrollEl.scrollTop=1e6,1)`); await sleep(350); }
  ok('pdf: the rest on scrolling', await until(`document.querySelectorAll('.litegral-media-tile.has-page').length>${near}`), await pages());
  ok('pdf: a broken one keeps its icon', await until(`${M}.tiles.some(t=>t.item.file.name==='Bad.pdf')&&!!${M}.tiles.find(t=>t.item.file.name==='Bad.pdf').el.querySelector('.litegral-media-card-icon')`));
  await ev(`(async()=>{await app.vault.delete(app.vault.getAbstractFileByPath('Pdfs'),true);const m=${M};m.kind='all';m.draw(true)})()`); await sleep(600); await settled();
  // Rename and delete are Obsidian's own dialogs
  await ev(`(async()=>{app.vault.setConfig('trashOption','local');await app.vault.create('Uses.md','![[Dot2.svg]]');await app.vault.create('Dot2.svg','<svg xmlns="http://www.w3.org/2000/svg" width="4" height="2"/>')})()`);
  const item = async (name, label) => { await until(`${M}.tiles.some(t=>t.item.file.name==='${name}')`); await sleep(300); await ev(`(()=>{const e=${M}.tiles.find(t=>t.item.file.name==='${name}').el,r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.x+9,clientY:r.y+9}));return 1})()`); await sleep(300); return ev(`(()=>{const i=[...document.querySelectorAll('.menu .menu-item')].find(e=>/^${label}/.test(e.innerText.trim()));i?.click();return !!i})()`); };
  ok('menu: rename', await item('Dot2.svg', 'Rename') && await until(`!!document.querySelector('.modal textarea,.modal input')`), await ev(`document.querySelector('.modal')?.innerText`));
  await ev(`(()=>{const i=document.querySelector('.modal textarea,.modal input');i.value='Dot3';i.dispatchEvent(new Event('input',{bubbles:true}));const b=[...document.querySelectorAll('.modal button')].find(e=>/save|rename/i.test(e.innerText));b.click();return 1})()`);
  ok('asks about links', await until(`[...document.querySelectorAll('.modal button')].some(e=>e.innerText==='Just once')`)); await ev(`([...document.querySelectorAll('.modal button')].find(e=>e.innerText==='Just once').click(),1)`);
  ok('renamed, and in the note too', await until(`(async()=>!!app.vault.getFileByPath('Dot3.svg')&&/Dot3/.test(await app.vault.read(app.vault.getFileByPath('Uses.md'))))()`), await ev(`app.vault.read(app.vault.getFileByPath('Uses.md'))`));
  ok('menu: delete asks first', await item('Dot3.svg', 'Delete') && await until(`!!document.querySelector('.modal button.mod-destructive')`) && await ev(`!!app.vault.getFileByPath('Dot3.svg')`));
  await ev(`(document.querySelector('.modal button.mod-destructive').click(),1)`);
  ok('deleted', await until(`!app.vault.getFileByPath('Dot3.svg')`)); ok('and gone from the gallery', await until(`!${M}.tiles.some(t=>t.item.file.name==='Dot3.svg')`));
  await ev(`app.vault.delete(app.vault.getFileByPath('Uses.md')).then(()=>1)`); await sleep(600); await settled();
  // The clipboard itself is left alone: it is the one of whoever runs this.
  await ev(`(async()=>{await app.vault.create('Dot.svg','<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="red"/></svg>');window.COPIED=[];navigator.clipboard.write=async([i])=>{const b=await createImageBitmap(await i.getType('image/png'));COPIED.push(b.width+'x'+b.height)}})()`);
  for (const n of ['IMG_1.png', 'Dot.svg']) { await until(`${M}.tiles.some(t=>t.item.file.name==='${n}')`); await ev(`(${M}.tiles.find(t=>t.item.file.name==='${n}').el.querySelector('.litegral-media-copy').click(),1)`); await sleep(500); }
  ok('copies pictures', (await ev(`COPIED.join()`)) === '1600x900,40x20', await ev(`COPIED.join()+[...document.querySelectorAll('.notice')].map(e=>e.innerText)`));
  await ev(`app.vault.delete(app.vault.getFileByPath('Dot.svg')).then(()=>1)`); await sleep(500); await settled();
  await ev(`(${M}.tiles.find(t=>t.item.file.name==='IMG_1.png').el.click(),1)`); await sleep(400);
  ok('large view', await ev(`document.querySelector('.litegral-media-stage img').naturalWidth===1600&&/In (The night train, Café|Café, The night train)/.test(document.querySelector('.litegral-media-notes').innerText)`));
  await shot('media-large');
  const before = await ev(`${M}.viewer.item.file.name`);
  await ev(`(document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})),document.querySelector('.litegral-media-viewer').isConnected)`);
  const right = await ev(`${M}.viewer.item.file.name`);
  await ev(`(document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})),1)`);
  const left = await ev(`${M}.viewer.item.file.name`);
  ok('arrow keys', right !== before || left !== before, [before, right, left]);
  await esc();
  ok('Escape goes back to all', await ev(`!${M}.viewer&&!!${M}.el`));
  await esc(); await sleep(250);
  ok('Escape closes, and the cursor is back', await ev(`!document.querySelector('.litegral-media')&&app.workspace.activeEditor.editor.hasFocus()&&app.workspace.activeEditor.editor.getCursor().ch===4`));

  const body = () => ev(`app.workspace.activeEditor.editor.getValue()`);
  await click('.litegral-media-button'); await settled();
  await ev(`(${M}.insert(app.vault.getFileByPath('Lonely.png')),1)`); await sleep(300);
  ok('insert at the cursor', (await body()).includes('Text ![[Lonely.png]] here') && (await ev(`!${M}.el`)), await body());
  await ev(`(app.workspace.activeEditor.editor.setCursor(0,5),1)`);
  await click('.litegral-media-button'); await settled();
  await ev(`(${M}.insert(app.vault.getFileByPath('Board.png')),1)`); await sleep(300);
  ok('never inside the title', (await body()).startsWith('# The night train\n![[Board.png]]\nText'), await body());

  // A real drag: the drawer moves away, and the file lands in the note.
  await click('.litegral-media-button'); await settled();
  const from = await ev(`(()=>{const r=${M}.tiles.find(t=>t.item.file.name==='IMG_3.png').el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  const mouse = (type, [x, y], buttons = 1) => a.c.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: 1 });
  await mouse('mouseMoved', from, 0); await sleep(250); await shot('media-hover');
  await mouse('mousePressed', from); await mouse('mouseMoved', [from[0] + 12, from[1] + 12]); await sleep(150); await mouse('mouseMoved', [from[0] + 30, from[1] + 30]); await sleep(350);
  ok('the drawer moves away', await ev(`!!document.querySelector('.litegral-media.is-away')`));
  const to = await ev(`(()=>{const v=app.workspace.activeEditor.editor.cm,p=v.coordsAtPos(v.state.doc.line(3).to);return [p.left,(p.top+p.bottom)/2]})()`);
  for (let i = 1; i <= 5; i++) { await mouse('mouseMoved', [from[0] + ((to[0] - from[0]) * i) / 5, from[1] + ((to[1] - from[1]) * i) / 5]); await sleep(60); }
  await mouse('mouseReleased', to, 0); await sleep(700);
  ok('dropped into the note', (await body()).includes('![[IMG_3.png]]'), await body());
  ok('and closed', await ev(`!${M}.el&&!${M}.isDragging`));

  // Files from other apps.
  await ev(`(()=>{const d=new DataTransfer();d.items.add(new File([new Uint8Array([1,2])],'New.pdf'));const b=document.querySelector('.litegral-media-button');for(const t of ['dragenter','dragover','drop'])b.dispatchEvent(new DragEvent(t,{dataTransfer:d,bubbles:true,cancelable:true}));return 1})()`);
  ok('files dropped on the button are added', await until(`!!app.vault.getFileByPath('New.pdf')`));

  // What a locked note uses must not show.
  const fill = () => ev(`(()=>{const f=document.querySelector('.litegral-lock-modal form');if(!f)return 0;f.querySelectorAll('input[type=password]').forEach(i=>i.value='some password');f.requestSubmit();return 1})()`);
  await ev(`(${P}.privateNotes.lockNote(app.vault.getFileByPath('Diary.md')),1)`); await sleep(800); await fill(); await sleep(2200); await fill(); await sleep(1200);
  await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath('Diary.md')).then(()=>1)`); await sleep(700);
  await ev(`(()=>{const i=document.querySelector('.mod-root input[type=password]');i.value='some password';i.closest('form').requestSubmit();return 1})()`);
  ok('unlocks', await until(`${P}.privateNotes.keys.size>0`)); await sleep(900);
  await click('.litegral-media-button'); await settled();
  ok('unlocked: known', (await find('diary')) === 'Secret.png', await names());
  await ev(`(${P}.privateNotes.lockAll(),1)`); await sleep(900);
  await ev(`(${M}.el||${M}.open(),1)`); await find(''); await sleep(300);
  ok('locked: held back', !(await names()).includes('Secret') && (await ev(`/hidden/.test(document.querySelector('.litegral-media-hint').innerText)`)), await names());
  ok('locked: search finds nothing', (await find('secret')) === '' && (await find('diary')) === '', await names());
  await find(''); await shot('media-locked');
  await click('.litegral-media-hint button'); await sleep(300); await settled();
  ok('shown when asked for', (await names()).includes('Secret.png'));
  await ev(`(app.workspace.getLeaf().openFile(app.vault.getFileByPath('Café.md')),1)`); await sleep(500);
  ok('opening a note closes it', await ev(`!${M}.el`));

  if (real) { // only to look at
    await ev(`(async()=>{for(const f of app.vault.getFiles())if(/^(IMG|Lonely|Board|Secret|Broken|New)/.test(f.name))await app.vault.delete(f);await app.vault.create('Rooms.md','# Rooms\\n'+app.vault.getFiles().filter(f=>f.extension==='jpg').map(f=>'![['+f.name+']]').join(' '));document.body.removeClass('theme-dark');document.body.addClass('theme-light')})()`);
    await sleep(900); await click('.litegral-media-button'); await settled(); await sleep(500); await shot('media-light');
    await ev(`(document.body.removeClass('theme-light'),document.body.addClass('theme-dark'),1)`); await sleep(400); await shot('media-dark'); await ev(`(${M}.close(),1)`); await sleep(200);
  }
  await ev(`${P}.setOption('media',false).then(()=>1)`); await sleep(300);
  ok('off: all gone', await ev(`!document.querySelector('.litegral-media-button,.litegral-media')&&!app.commands.commands['prose-by-litegral:open-media']`));
  await ev(`${P}.setOption('media',true).then(()=>1)`); await sleep(500);
  ok('on again', await ev(`!!document.querySelector('.litegral-media-button')&&!!app.commands.commands['prose-by-litegral:open-media']`));
  const errors = await ev(`ERR.filter(e=>/media|uncaught|rejection/i.test(e))`);
  ok('no errors', !errors.length, errors);
});
