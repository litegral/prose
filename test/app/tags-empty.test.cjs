const { run, sleep, fs } = require('./lib.cjs');
run('te', 60000, async ({ ev, V, c, vault, shot, reconnect }) => {
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const list = () => ev(`document.querySelector('.litegral-tags').innerText.trim()`);
  for (const f of fs.readdirSync(vault).filter((n) => n.endsWith('.md'))) fs.unlinkSync(vault + f);
  await sleep(1200);
  ok('says how to add one', /^no tags yet/i.test(await list()), await list());
  await shot('empty');
  fs.writeFileSync(vault + 'A.md', '# A\n\nhas an #idea\n');
  await sleep(1200);
  ok('gone with the first tag', /^idea$/i.test(await list()), await list());
  fs.writeFileSync(vault + 'A.md', '# A\n\nnothing\n');
  await sleep(1500);
  ok('back with none left', /^no tags yet/i.test(await list()), await list());
  await ev(`(app.commands.executeCommandById('app:reload'),1)`).catch(() => {});
  await sleep(1500);
  await reconnect();
  ok('after a restart', /^no tags yet/i.test(await list()), await list());
});
