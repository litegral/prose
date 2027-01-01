// Which line is the title when a file has another name: a main heading always, plain text only if the user wants it to.
// The file name only follows, and opening a note changes nothing.
const { run, sleep, fs } = require('./lib.cjs');
run('fl', 90000, async ({ ev, c, P, V, vault, shot }) => {
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const today = await ev(`window.moment().format('YYYY-MM-DD')`);
  const notes = {
    'Systems.md': '\n## Systems consume list\n\nBased on posts.\n\n### 1. Basics\n\ntext\n',
    'Zoo.md': 'A plain first line\n\nThe body\n',
    'Mid.md': '# Big one\n\nThe body\n',
    'Row.md': '---\nk: 1\n---\nA line in a row\n\nThe body\n',
    'README.md': 'Read this first\n\nThe body\n',
    'Pancakes.md': '## Ingredients\n\nflour\n\n## Steps\n\nmix\n',
    'Empty one.md': '',
    'Picture.md': '![[a.png]]\n',
    [today + '.md']: 'Woke up early\n\nThe body\n',
  };
  await ev(`(app.vault.setConfig('alwaysUpdateLinks',true),1)`); // or Obsidian asks
  for (const [name, text] of Object.entries(notes)) fs.writeFileSync(vault + name, text);
  await sleep(1500);
  const card = (title) => ev(`(()=>{const k=[...document.querySelectorAll('.litegral-note-card')].find(k=>k.querySelector('.litegral-note-title').textContent===${JSON.stringify(title)});return k?k.querySelector('.litegral-note-body').textContent:null})()`);
  const above = () => ev(`(()=>{const e=document.querySelector('.mod-root .mod-active .inline-title');return e&&e.offsetHeight?e.textContent:''})()`);
  const open = async (name) => { await ev(`app.workspace.getLeaf().openFile(app.vault.getFileByPath(${JSON.stringify(name)})).then(()=>1)`); await sleep(700); };
  const edit = async (line, ch, text) => { await ev(`(${V}.editor.focus(),${V}.editor.setCursor(${line},${ch}),1)`); await c.send('Input.insertText', { text }); await sleep(150); };
  ok('at first, plain text leaves the name', (await card('Zoo')) === 'A plain first line The body' && (await card('A plain first line')) === null, await card('Zoo'));
  ok('so does one of several headings', (await card('Pancakes')) !== null && (await card('Ingredients')) === null);
  ok('a main heading is the title', (await card('Systems consume list')) !== null && (await card('Big one')) !== null);
  for (const [name, shown] of [['Zoo.md', 'Zoo'], ['Pancakes.md', 'Pancakes'], ['Systems.md', ''], ['Mid.md', '']]) { await open(name); ok(`at first, above ${name}: ${shown || 'nothing'}`, (await above()) === shown, await above()); }
  await open('Zoo.md'); await edit(0, 3, 'n'); await open('Pancakes.md'); await edit(0, 5, 'n'); await open('Mid.md'); await sleep(800);
  ok('and editing them renames nothing', fs.existsSync(vault + 'Zoo.md') && fs.existsSync(vault + 'Pancakes.md'), fs.readdirSync(vault));
  fs.writeFileSync(vault + 'Zoo.md', notes['Zoo.md']); fs.writeFileSync(vault + 'Pancakes.md', notes['Pancakes.md']); await sleep(600);
  await open('Zoo.md');
  await ev(`${P}.setOption('firstLineAlways',true)`); await sleep(700);
  ok('the setting works at once, list and page', (await card('A plain first line')) === 'The body' && (await above()) === '' && (await card('Ingredients')) !== null, [await card('A plain first line'), await above()]);
  await ev(`${P}.setOption('firstLineAlways',false)`); await sleep(700);
  ok('and back', (await card('Zoo')) !== null && (await above()) === 'Zoo', await above());
  await ev(`${P}.setOption('firstLineAlways',true)`); await sleep(700);
  ok('card: a lower heading is the title', (await card('Systems consume list')) === 'Based on posts. Basics text', await card('Systems consume list'));
  ok('card: a paragraph is the title', (await card('A plain first line')) === 'The body', await card('A plain first line'));
  ok('card: an H1 is the title', (await card('Big one')) === 'The body');
  ok('card: notes with properties, README and daily notes keep their name', (await card('Row')) !== null && (await card('README')) !== null);
  await ev(`(()=>{const p=app.internalPlugins.plugins['daily-notes'];return p.enabled?1:p.enable(true)})()`); await sleep(300);
  for (const [name, shown] of [['Systems.md', ''], ['Zoo.md', ''], ['Mid.md', ''], ['Row.md', 'Row'], ['README.md', 'README'], ['Empty one.md', 'Empty one'], ['Picture.md', 'Picture'], [today + '.md', today]]) {
    await open(name); ok(`above the text of ${name}: ${shown || 'nothing'}`, (await above()) === shown, await above());
    if (name === 'Systems.md') await shot('systems');
  }
  ok('opening renames nothing', Object.keys(notes).every((name) => fs.existsSync(vault + name)));
  // Sorted by what the list shows.
  await ev(`${P}.setNoteOrder('title')`); await sleep(900);
  const list = await ev(`[...document.querySelectorAll('.litegral-note-card .litegral-note-title')].map(e=>e.textContent)`);
  ok('title order follows the titles', list.join() === [...list].sort(new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare).join() && list.includes('A plain first line'), list);
  // Editing the body leaves the file alone; editing the title names it, and links follow.
  fs.writeFileSync(vault + 'Linker.md', '# Linker\n\n[[Zoo]] [[Systems]]\n'); await sleep(900);
  const type = async (line, ch, text) => { await ev(`(${V}.editor.focus(),${V}.editor.setCursor(${line},${ch}),1)`); await c.send('Input.insertText', { text }); await sleep(150); };
  await open('Zoo.md'); await type(2, 3, 'x'); await open('Linker.md'); await sleep(500);
  ok('editing the body renames nothing', fs.existsSync(vault + 'Zoo.md'));
  await open('Zoo.md'); await type(0, 1, ' very'); await open('Linker.md'); await sleep(900);
  ok('editing a plain title names the file', fs.existsSync(vault + 'A very plain first line.md') && !fs.existsSync(vault + 'Zoo.md'), fs.readdirSync(vault));
  await open('Systems.md'); await type(1, 10, 's'); await open('Linker.md'); await sleep(900);
  ok('editing a lower heading too', fs.existsSync(vault + 'Systemss consume list.md'), fs.readdirSync(vault));
  const links = fs.readFileSync(vault + 'Linker.md', 'utf8');
  ok('links follow', links.includes('[[A very plain first line]]') && links.includes('[[Systemss consume list]]'), links);
  await open('Row.md'); await type(3, 1, 'x'); await open(today + '.md'); await type(0, 1, 'x'); await open('Linker.md'); await sleep(900);
  ok('a row of a base and a daily note keep their names', fs.existsSync(vault + 'Row.md') && fs.existsSync(vault + today + '.md'), fs.readdirSync(vault));
  await ev(`${P}.setOption('titles',false)`); await sleep(600);
  ok('no errors', !(await ev(`ERR.filter(e=>/prose/i.test(e))`)).length, await ev('ERR'));
});
