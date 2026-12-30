const { run, sleep, fs } = require('./lib.cjs');
run('rib', 80000, async ({ ev, P, c, vault, shot, reconnect }) => {
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  const state = () => ev(`(()=>{const r=app.workspace.leftRibbon.containerEl,b=document.querySelector('.sidebar-toggle-button.mod-left'),n=document.querySelector('.mod-left-split .workspace-tab-header-container').getBoundingClientRect(),q=b.getBoundingClientRect();return {shown:r.offsetWidth>0,setting:app.vault.getConfig('showRibbon'),option:${P}?.isOn('hideRibbon'),nav:n.left,button:[q.left,q.width],inRibbon:!!b.closest('.workspace-ribbon')}})()`);
  const saved = () => JSON.parse(fs.readFileSync(vault + '.obsidian/appearance.json', 'utf8')).showRibbon;

  // Someone shows it in Obsidian's own settings.
  await ev(`(app.vault.setConfig('showRibbon',true),1)`); await sleep(1500);
  let s = await state();
  ok('shown from Obsidian: Prose steps aside', s.shown && s.option === false && s.inRibbon, s);
  await shot('shown');
  const wide = s.nav;
  // A new user: Obsidian shows the ribbon, and Prose hides it.
  await ev(`${P}.setOption('hideRibbon',true)`); await sleep(600);
  s = await state();
  ok('hidden, without a gap', !s.shown && s.nav === 0 && wide > 20 && !s.inRibbon && s.button[1] > 0, { s, wide });
  ok('Obsidian\'s setting is untouched', s.setting === true && saved() === true, s);
  await shot('hidden');
  await ev(`app.commands.executeCommandById('app:reload')`).catch(() => {}); await sleep(1500); await reconnect();
  s = await state();
  ok('still hidden after a restart', !s.shown && s.setting === true && s.option === true && s.nav === 0, s);
  await ev(`app.plugins.disablePlugin('prose-by-litegral')`); await sleep(800);
  s = await state();
  ok('back when Prose is off', s.shown && s.inRibbon, s);
  await ev(`app.plugins.enablePlugin('prose-by-litegral')`); await sleep(1200);
  s = await state();
  ok('hidden when Prose is turned on', !s.shown && s.nav === 0, s);
  // Hidden in Obsidian too: turning the option off does not show it.
  await ev(`(app.vault.setConfig('showRibbon',false),1)`); await sleep(400);
  await ev(`${P}.setOption('hideRibbon',false)`); await sleep(400);
  s = await state();
  ok('stays hidden if Obsidian hides it', !s.shown && s.option === false, s);
});
