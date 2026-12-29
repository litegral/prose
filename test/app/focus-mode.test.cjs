const { run, sleep } = require('./lib.cjs');
run('fo', 60000, async ({ c, ev, shot, P, V }) => {
  let bad = 0;
  const ok = (name, passed, info = '') => {
    if (!passed) bad++;
    console.log(passed ? 'ok  ' : 'FAIL', name, passed ? '' : JSON.stringify(info));
  };
  const type = async (text) => {
    await c.send('Input.insertText', { text });
    await sleep(600);
  };
  const isOn = () => ev(`document.body.classList.contains('litegral-focus')`);
  // Every visible thing outside the note that is still drawn, and every color but the note's.
  const look = () => ev(`(() => {
    const note = document.querySelector('.mod-root .workspace-leaf.mod-active .cm-editor');
    const shown = (e) => { for (let x = e; x; x = x.parentElement) if (+getComputedStyle(x).opacity < 0.05) return false; return e.getClientRects().length > 0; };
    const rest = ['.workspace-tab-header', '.litegral-history', '.sidebar-toggle-button', '.titlebar-button', '.status-bar-item']
      .filter((s) => [...document.querySelectorAll('.mod-root ' + s + ', .workspace > ' + s + ', .titlebar ' + s + ', .status-bar ' + s)].some(shown));
    const colors = [];
    for (let x = 4; x < innerWidth; x += 40) for (const y of [3, 20, 38, 60, innerHeight - 6]) {
      for (let e = document.elementFromPoint(x, y); e; e = e.parentElement) {
        const color = getComputedStyle(e).backgroundColor;
        if (shown(e) && !/, 0\\)$|transparent/.test(color)) { colors.push(color); break; }
      }
    }
    return { rest, colors: [...new Set(colors)], top: Math.round(note.getBoundingClientRect().top), left: Math.round(note.getBoundingClientRect().left) };
  })()`);

  // Neither the real mouse nor other windows should matter.
  await ev(`(() => {
    const mode = ${P}.features.find(([key]) => key === 'focusMode')[1];
    window.CURSOR = { x: 500, y: 500 };
    mode.cursor = () => window.CURSOR;
    ${P}.pageCursor = () => ({ x: 700, y: 450 });
    addEventListener('blur', (evt) => { if (evt.target === window) evt.stopImmediatePropagation(); }, true);
    app.workspace.leftSplit.expand();
    app.workspace.rightSplit.collapse();
  })()`);
  await sleep(700);
  const focus = () => ev(`(${V}.editor.focus(), ${V}.editor.setCursor(2, 0), 1)`);
  await focus();
  await type('a');
  ok('off while the sidebar is open', !(await isOn()));

  await ev(`(app.workspace.leftSplit.collapse(), 1)`);
  await sleep(700);
  await focus();
  const before = await look();
  ok('all there before typing', before.rest.length >= 4 && before.colors.length > 1, before);
  await type('b');
  const during = await look();
  ok('on in one pane', await isOn());
  ok('only the note is left', !during.rest.length, during);
  ok('one color', during.colors.length === 1, during);
  ok('the text did not move', during.top === before.top && during.left === before.left, { before, during });
  await shot('focus-dark');

  await ev(`(app.workspace.leftSplit.expand(), 1)`);
  await sleep(700);
  ok('opening the sidebar ends it', !(await isOn()));
  await ev(`(app.workspace.leftSplit.collapse(), 1)`);
  await sleep(700);
  await focus();
  await type('c');
  ok('on again', await isOn());
  await ev(`(window.CURSOR = { x: 540, y: 500 }, 1)`);
  await sleep(700);
  const after = await look();
  ok('the mouse brings it all back', !(await isOn()) && after.rest.join() === before.rest.join() && after.colors.join() === before.colors.join(), { before, after });

  await ev(`(app.changeTheme('moonstone'), 1)`);
  await sleep(700);
  await focus();
  await type('d');
  const light = await look();
  ok('light too', !light.rest.length && light.colors.length === 1, light);
  await shot('focus-light');
  console.log(`${bad} failed`);
});
