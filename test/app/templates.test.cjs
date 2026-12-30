const { run, sleep, fs } = require('./lib.cjs');
run('tp', 100000, async (a) => {
  const { ev, P, V, vault, shot } = a;
  const T = `${P}.templates`, M = `${P}.media`;
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const until = async (x) => { for (let i = 0; i < 40; i++) { if (await ev(x)) return true; await sleep(100); } return false; };
  const ls = (d = '') => fs.readdirSync(vault + d);
  const read = (f) => fs.readFileSync(vault + f, 'utf8');
  const got = () => ev(`(()=>{const e=${V}.editor,p=e.posToOffset(e.getCursor()),t=e.getValue();return t.slice(0,p)+'‸'+t.slice(p)})()`);
  const type = async (text) => { await a.c.send('Input.insertText', { text }); await sleep(200); };
  const key = async (k, code, text) => { for (const t of ['keyDown', 'keyUp']) await a.c.send('Input.dispatchKeyEvent', { type: t, key: k, code: k, windowsVirtualKeyCode: code, text: t === 'keyDown' ? text : undefined }); await sleep(150); };
  const enter = () => key('Enter', 13, '\r');
  const open = (f) => ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath(${JSON.stringify(f)})).then(()=>1)`);
  const menu = () => ev(`[...document.querySelectorAll('.menu .menu-item-title')].map(e=>e.innerText)`);
  const pick = (t) => ev(`([...document.querySelectorAll('.menu .menu-item')].find(e=>e.innerText.trim()===${JSON.stringify(t)})?.click(),1)`);
  const list = () => ev(`[...document.querySelectorAll('.litegral-templates .suggestion-item')].map(e=>e.innerText.replace(/\\n/g,'|'))`);
  const choose = async (n) => { await ev(`(${T}.choose(),1)`); await until(`!!document.querySelector('.litegral-templates')`); await ev(`([...document.querySelectorAll('.litegral-templates .suggestion-item')].find(e=>e.innerText.startsWith(${JSON.stringify(n)})).click(),1)`); await sleep(900); };
  const name = async (n) => { await until(`!!document.querySelector('.litegral-template-name input')`); await ev(`(()=>{const f=document.querySelector('.litegral-template-name form');${n === null ? '' : `f.querySelector('input').value=${JSON.stringify(n)};`}f.requestSubmit();return 1})()`); await sleep(700); };
  const cards = () => ev(`[...document.querySelectorAll('.litegral-note-card .litegral-note-title')].map(e=>e.innerText)`);
  const today = await ev(`moment().format('YYYY-MM-DD')`);

  // nothing yet
  await ev(`(${P}.showNewMenu(document.querySelector('.litegral-new')),1)`); await sleep(250);
  ok('in the new menu', (await menu()).includes('From template'), await menu());
  await pick('From template'); await until(`!!document.querySelector('.litegral-templates')`);
  ok('empty at first', !(await list()).length && /No templates yet/.test(await ev(`document.querySelector('.litegral-templates').innerText`)));
  await shot('tpl-empty');
  await key('Escape', 27);
  ok('no folder made yet', !ls().includes('Templates'));

  // save a note as one
  fs.writeFileSync(vault + 'With Sam.md', '---\ncreated: 2024-01-02\nproject: Boat\nperson: "{{title}}"\n---\n# With Sam\n\nMet on {{date}} with {{title}}.\n\n## Agenda\n\n- [ ] Prepare\n- Talk\n');
  await until(`!!app.vault.getFileByPath('With Sam.md')`); await open('With Sam.md'); await sleep(500);
  await ev(`(()=>{const m=new (${V}.constructor.name?Object:Object)();window.IT=[];const f=()=>({setTitle(t){this.t=t;return this},setIcon(){return this},setSection(){return this},setWarning(){return this},setDisabled(){return this},setChecked(){return this},onClick(c){IT.push([this.t,c]);return this}});app.workspace.trigger('file-menu',{addItem(c){c(f());return this},addSeparator(){return this},setSectionSubmenu(){return this}},app.vault.getFileByPath('With Sam.md'),'x');return 1})()`);
  ok('in the note menu', await ev(`IT.some(i=>i[0]==='Save as template')`), await ev(`IT.map(i=>i[0])`));
  await ev(`(IT.find(i=>i[0]==='Save as template')[1](),1)`); await until(`!!document.querySelector('.litegral-template-name')`);
  ok('name filled in', (await ev(`document.querySelector('.litegral-template-name input').value`)) === 'With Sam');
  await shot('tpl-save');
  await name('Meeting');
  ok('copy saved', ls().includes('With Sam.md') && ls('Templates').join() === 'Meeting.md', ls());
  const saved = read('Templates/Meeting.md');
  ok('title and date became placeholders', saved.includes('# {{title}}\n') && saved.includes('created: "{{date:YYYY-MM-DD}}"') && saved.includes('project: Boat'), saved);
  ok('note untouched', read('With Sam.md').includes('# With Sam'));
  ok('Obsidian uses the same folder', (await ev(`app.internalPlugins.plugins.templates.instance.options.folder`)) === 'Templates' && JSON.parse(read('.obsidian/templates.json')).folder === 'Templates');
  await sleep(500);
  ok('not in the note list', (await cards()).includes('With Sam') && !(await cards()).includes('Meeting'), await cards());
  await ev(`(IT.find(i=>i[0]==='Save as template')[1](),1)`); await name('meeting');
  ok('same name refused', /already/.test(await ev(`document.querySelector('.litegral-template-error').innerText`)) && read('Templates/Meeting.md') === saved);
  await key('Escape', 27);

  // start from one
  await choose('Meeting');
  const file = await ev(`${V}.file.path`);
  ok('new note, cursor in the title', file === 'Untitled.md' && (await got()).includes('---\n# ‸\n') && (await got()).includes(`Met on ${today} with .`), [file, await got()]);
  ok('writing at once', await ev(`document.activeElement.classList.contains('cm-content')`));
  await shot('tpl-new');
  await type('Ana: plans'); await enter(); await sleep(1200);
  const filled = await got();
  ok('title goes to its places', filled.includes(`with Ana: plans.`) && filled.includes('person: "Ana: plans"'), filled);
  ok('named after the title', ls().includes('Ana - plans.md'), ls());
  await ev(`(${V}.editor.undo(),1)`); await ev(`(${V}.editor.redo(),1)`); await sleep(100);
  ok('undo leaves the places alone', (await got()).includes('with Ana: plans.'), await got());
  // untouched: goes away
  await choose('Meeting'); await sleep(600);
  ok('open', ls().includes('Untitled.md'));
  await open('Weekly review.md'); await sleep(2600);
  ok('unchanged note goes away', !ls().includes('Untitled.md'), ls());
  await choose('Meeting'); await ev(`(${V}.editor.focus(),${V}.editor.setCursor(${V}.editor.lastLine(),0),1)`); await type('kept');
  await open('Weekly review.md'); await sleep(2600);
  ok('changed note stays', ls().includes('Untitled.md') && read('Untitled.md').includes('kept'), ls());
  fs.unlinkSync(vault + 'Untitled.md');

  // a title of its own, a template in a folder, Templater
  fs.mkdirSync(vault + 'Templates/Work'); fs.writeFileSync(vault + 'Templates/Work/Week.md', '# Week {{date:YYYY}}\n\n- [ ] Plan\n'); fs.writeFileSync(vault + 'Templates/Script.md', '# {{title}}\n<% tp.date.now() %>\n');
  await until(`${T}.list().length===3`);
  await ev(`(${T}.choose(),1)`); await until(`!!document.querySelector('.litegral-templates')`); await sleep(200);
  ok('list', (await list()).join() === 'Meeting,Script,Week|Work', await list());
  await shot('tpl-pick'); await key('Escape', 27);
  await choose('Week');
  ok('named by the template', (await ev(`${V}.file.path`)) === `Week ${today.slice(0, 4)}.md`, await ev(`${V}.file.path`));
  await open('Weekly review.md'); await sleep(1500);
  ok('and stays', ls().includes(`Week ${today.slice(0, 4)}.md`));
  await choose('Script');
  ok('no Templater: says so, makes nothing', (await ev(`[...document.querySelectorAll('.notice')].some(n=>/needs the Templater/.test(n.innerText))`)) && !ls().includes('Untitled.md'), ls());
  // a stand-in with the functions of the real one
  await ev(`(app.plugins.plugins['templater-obsidian']={settings:{templates_folder:'Tools'},templater:{create_new_note_from_template:async(t,f,n)=>{const x=await app.vault.read(t);window.TPA=[f.path,n];return app.vault.create(app.vault.getAvailablePath(n,'md'),x.replace(/<%[^%]*%>/g,'RAN'))},append_template_to_active_file:async(t)=>app.workspace.activeEditor.editor.replaceSelection('APPENDED')}},1)`);
  await choose('Script');
  ok('Templater runs it', (await got()) === '# ‸\nRAN\n', await got());
  ok('its folder counts too', await ev(`app.vault.createFolder('Tools').then(()=>app.vault.create('Tools/Other.md','x')).then(()=>${T}.list().map(t=>t.name).join())==='x'||${T}.list().map(t=>t.name).join()`) !== '' && await until(`${T}.list().some(t=>t.name==='Other')`));

  // insert with /
  await ev(`app.vault.create('Page.md','# Page\\n\\nBuy ').then(()=>1)`); await open('Page.md'); await sleep(300);
  await ev(`(${V}.editor.focus(),${V}.editor.setCursor(2,4),1)`);
  await type('/meet'); await sleep(300);
  const found = await ev(`[...document.querySelectorAll('.litegral-slash .suggestion-item')].map(e=>e.innerText.replace(/\\n/g,'|'))`);
  ok('found with /', found.join() === 'Meeting|Template', found); await shot('tpl-slash');
  await enter(); await sleep(900);
  const page = await ev(`${V}.editor.getValue()`);
  ok('inserted without a second title', page.includes('# Page\n') && !page.includes('{{') && page.includes(`Buy \nMet on ${today} with Page.`) && (page.match(/^# /gm) ?? []).length === 1, page);
  ok('properties joined', /^---\n[\s\S]*project: Boat[\s\S]*---\n# Page/.test(page), page);
  await ev(`(${V}.editor.setCursor(${V}.editor.offsetToPos(${V}.editor.getValue().length)),1)`); await enter(); await type('/script'); await sleep(300); await enter(); await sleep(600);
  ok('Templater inserts its own', (await ev(`${V}.editor.getValue()`)).includes('APPENDED') && !(await ev(`${V}.editor.getValue()`)).includes('/script'), await got());

  // the gallery
  await ev(`(${T}.manage(),1)`); await until(`${M}.tiles?.length===5`); await sleep(300);
  ok('gallery', (await ev(`[...document.querySelectorAll('.litegral-media-tile .litegral-media-card-name')].map(e=>e.innerText).join()`)).startsWith('New template,Meeting,Other,Script,Week'), await ev(`document.querySelector('.litegral-media').innerText`));
  await shot('tpl-gallery');
  await ev(`(document.body.classList.replace('theme-dark','theme-light'),1)`); await sleep(300); await shot('tpl-gallery-light'); await ev(`(document.body.classList.replace('theme-light','theme-dark'),1)`);
  await ev(`(${M}.showKinds(),1)`); await sleep(200);
  ok('in its menu', (await menu()).includes('Templates'), await menu()); await pick('All media'); await sleep(500);
  ok('not among all media', await ev(`${M}.tiles.every(t=>t.item.type!=='template')`));
  await ev(`(${M}.open('template'),1)`); await until(`${M}.tiles?.length===5`);
  await ev(`(()=>{const i=${M}.searchEl;i.value='work';i.dispatchEvent(new Event('input'));return 1})()`); await sleep(500);
  ok('search', (await ev(`${M}.tiles.map(t=>t.item.file?.basename).join()`)) === 'Week');
  await ev(`(${M}.tiles[0].el.click(),1)`); await sleep(700);
  ok('opens to edit, with a label', (await ev(`${V}.file.path`)) === 'Templates/Work/Week.md' && (await ev(`document.querySelector('.litegral-template-label')?.innerText.trim()`)) === 'Template · Week' && !(await ev(`!!${M}.el`)));
  await shot('tpl-edit');
  await ev(`${V}.leaf.setViewState({type:'markdown',state:{...${V}.getState(),mode:'preview'}}).then(()=>1)`); await sleep(500);
  ok('label when reading', await ev(`!!document.querySelector('.markdown-reading-view .litegral-template-label')`));
  await ev(`${V}.leaf.setViewState({type:'markdown',state:{...${V}.getState(),mode:'source'}}).then(()=>1)`);
  await open('Page.md'); await sleep(400);
  ok('no label on notes', !(await ev(`!!document.querySelector('.litegral-template-label')`)));
  await ev(`(${T}.make(),1)`); await name('Fresh');
  ok('new template', (await ev(`${V}.file.path`)) === 'Templates/Fresh.md' && (await got()) === '# {{title}}\n\n‸', await got());
  // off
  await ev(`${P}.setOption('templates',false)`); await sleep(300);
  await ev(`(${P}.showNewMenu(document.querySelector('.litegral-new')),1)`); await sleep(250);
  ok('off', !(await menu()).includes('From template') && !(await ev(`!!document.querySelector('.litegral-template-label')`)) && !(await ev(`!!app.commands.commands['prose-by-litegral:new-from-template']`)));
});
