const { run, sleep, fs } = require('./lib.cjs');
const n = 'pn';
let bad = 0;
const ok = (n, v, x = '') => {
  if (!v) bad++;
  console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
};
run('pn', 50000, async (a) => {
  const { ev, r, P, V } = a;
  const N = P + '.privateNotes';
  await ev(`(${N}.hello.supported=async()=>false,${N}.setUp(),1)`);
  await sleep(600);
  await ev(
    `(()=>{const f=document.querySelector('.litegral-lock-modal form');f.querySelectorAll('input[type=password]').forEach(i=>i.value='some password');f.requestSubmit()})()`,
  );
  await sleep(1000);
  await ev(`${N}.unlock('some password')`).catch(() => {});
  await ev(`${N}.createNote()`);
  await sleep(1200);
  for (const ch of 'Vault') {
    await a.c.send('Input.insertText', { text: ch });
  }
  await a.c.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    text: '\r',
  });
  await a.c.send('Input.insertText', { text: 'QUOKKASECRET body text' });
  await ev(`${V}.editor.replaceSelection('\\n\\n## QUOKKAHEAD one\\nx\\n## QUOKKAHEAD two\\ny')`);
  await sleep(3000);
  r(
    'open at quit',
    await ev(`[${V}.file.path,${V}.litegralPrivate?.open,${V}.getViewData().includes('QUOKKASECRET')]`),
  );
  const S = 'aud/' + n + '/ud/snapshots/';
  const look = () =>
    fs.existsSync(S)
      ? fs.readdirSync(S).map((f) => {
          const t = fs.readFileSync(S + f, 'utf8');
          return {
            size: t.length,
            secret: t.includes('QUOKKA'),
            cards: (t.match(/litegral-note-card/g) || []).length,
            time: Math.round(fs.statSync(S + f).mtimeMs) % 1e7,
          };
        })
      : 'none';
  // leaving the window: the event Obsidian listens to, while it believes it is not focused
  const blur = async () => {
    await ev(
      `(()=>{const w=window.electronWindow;window.OF??=w.isFocused;w.isFocused=()=>false;window.dispatchEvent(new Event('focuschange'));return 1})()`,
    );
    await sleep(3200);
  };
  const clean = (s) => s !== 'none' && s.length > 0 && s.every((x) => !x.secret);
  await blur();
  ok('nothing private saved while unlocked', clean(look()), look());
  await ev(`(${N}.lockAll(),1)`);
  await sleep(900);
  await blur();
  ok('nor once locked', clean(look()) && look()[0].cards > 0, look());
  // left unlocked at the end: run.mjs looks for the text again after Obsidian has closed
  await ev(`${N}.unlock('some password')`);
  await ev(`${N}.reveal(${V})`).catch(() => {});
  await sleep(900);
  ok('unlocked before quitting', await ev(`${V}.getViewData().includes('QUOKKASECRET')`));
  console.log(bad + ' failed');
});
