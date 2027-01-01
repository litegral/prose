// Some themes turn the buttons at the top of the sidebar into a bar of icons, or move the vault row, with very specific rules.
const { run, sleep, fs } = require('./lib.cjs');
const THEME = `
  .workspace .mod-sidedock .workspace-tab-header-container { padding-block: 8px; align-items: center; }
  body:is(.x, :not(.y)) .mod-sidedock.mod-left-split .mod-top-left-space .workspace-tab-header-container { height: fit-content; padding: 0; }
  body:is(.x, :not(.y)):not(.a):not(.b):not(.c) .mod-sidedock.mod-left-split .mod-top-left-space .workspace-tab-header-container-inner { margin: -40px 48px 0 0; padding: 0 8px; height: 100%; }
  body:is(.x, :not(.y)):not(.a):not(.b):not(.c) .mod-sidedock.mod-left-split .mod-top-left-space .workspace-tab-header { height: auto; padding: 8px 12px; }
  body:not(.a):not(.b) .mod-sidedock.mod-left-split .workspace-sidedock-vault-profile { position: absolute; inset: auto 0 0; }
  body:not(.a):not(.b):not(.c):not(.d) .workspace .mod-sidedock.mod-left-split { margin: 8px; }
  body:not(.a):not(.b) .workspace .mod-sidedock .workspace-tab-header:active svg.svg-icon { scale: 0.75; opacity: 0.75; }
  body:is(.x, :not(.y)):not(.a):not(.b):not(.c) .mod-sidedock.mod-left-split .workspace-tab-header:hover .workspace-tab-header-inner { background-color: transparent; }
  body:not(.a):not(.b):not(.c):not(.d) .mod-sidedock.mod-left-split .workspace-sidedock-vault-profile:not(:hover) .workspace-drawer-vault-switcher:not(.has-active-menu) { opacity: 0; pointer-events: none; }
  body:is(.x, :not(.y)):not(.a):not(.b):not(.c) .workspace-split.mod-root .workspace-tabs .workspace-tab-header .workspace-tab-header-inner { height: 20px; margin-bottom: 8px; }`;
run('th', 60000, async ({ ev, vault, shot, c }) => {
  const ok = (n, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x));
  fs.writeFileSync(vault + 'Many.md', `# Many\n\n- [ ] task\n\n${Array.from({ length: 60 }, (_, i) => `#tag${i}`).join(' ')}\n`);
  await sleep(1500);
  // Rows that are not where they can be clicked.
  const lost = () => ev(`(()=>{const q=s=>[...document.querySelectorAll(s)];return[...q('.mod-left-split .mod-top > .workspace-tab-header-container .workspace-tab-header'),...q('.litegral-list-row'),...q('.litegral-tag').slice(0,4),...q('.mod-left-split .workspace-sidedock-vault-profile')].filter(e=>e.offsetParent).filter(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.x<0||r.width<120||r.height<24||!e.contains(hit)}).map(e=>e.innerText||e.className)})()`);
  const lefts = () => ev(`[...document.querySelectorAll('.mod-left-split .mod-top .workspace-tab-header-inner-icon, .litegral-tag .litegral-tag-icon')].filter(e=>e.offsetParent).map(e=>Math.round(e.getBoundingClientRect().left))`);
  ok('all in place at first', !(await lost()).length, await lost());
  await ev(`(document.head.insertAdjacentHTML('beforeend','<style id="fake-theme">'+${JSON.stringify(THEME)}+'</style>'),1)`);
  await sleep(500);
  await shot('theme');
  ok('and with a theme that moves them', !(await lost()).length, await lost());
  ok('icons in one line', new Set(await lefts()).size === 1, await lefts());
  const button = '.mod-left-split .mod-top .workspace-tab-header';
  const at = await ev(`(()=>{const r=document.querySelector('${button}').getBoundingClientRect();return[r.x+60,r.y+12]})()`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at[0], y: at[1] });
  await sleep(400);
  ok('a button lights up under the cursor', await ev(`getComputedStyle(document.querySelector('${button} .workspace-tab-header-inner')).backgroundColor!=='rgba(0, 0, 0, 0)'`));
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at[0], y: at[1], button: 'left', clickCount: 1 });
  await sleep(300);
  ok('its icon keeps its size when pressed', await ev(`(()=>{const e=document.querySelector('${button}'),s=getComputedStyle(e.querySelector('.workspace-tab-header-inner-icon > svg'));return e.matches(':active')&&s.scale==='none'&&s.opacity==='1'})()`));
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at[0], y: at[1], button: 'left', clickCount: 1 });
  await sleep(200);
  ok('the vault has its name', await ev(`getComputedStyle(document.querySelector('.mod-left-split .workspace-drawer-vault-switcher')).opacity==='1'`));
  ok('note tabs keep their height', await ev(`document.querySelector('.mod-root .workspace-tab-header.is-active .workspace-tab-header-inner').offsetHeight===28`));
  await ev(`(document.getElementById('fake-theme').remove(),1)`);

  // A dark sidebar next to a light page: the page's dark text cannot be read there.
  const themed = (css) => ev(`(()=>{document.getElementById('fake-theme')?.remove();document.head.insertAdjacentHTML('beforeend','<style id="fake-theme">'+${JSON.stringify(css)}+'</style>');app.workspace.trigger('css-change')})()`);
  const color = () => ev(`getComputedStyle(document.querySelector('.litegral-list-title')).color`);
  const normal = await color();
  await ev(`(app.changeTheme('moonstone'),1)`);
  const light = await color();
  ok('the sidebar has the color of the theme', light !== normal && !(await ev(`document.body.hasClass('litegral-sidebar-colors')`)), [normal, light]);
  await themed('.theme-light { --background-secondary: #2a2b2d; --nav-item-color: #b9bbc0; --nav-item-color-hover: #ffffff; }');
  ok('bright on a dark sidebar', (await color()) === 'rgb(255, 255, 255)', await color());
  await themed('.theme-light { --nav-item-color-active: #ffffff; }');
  ok('and back', (await color()) === light, await color());
  // A page with a small gap around it has the word count inside; one that reaches the edge, in the window's corner.
  const corner = () => ev(`(()=>{const r=document.querySelector('.status-bar').getBoundingClientRect();return[Math.round(innerWidth-r.right),Math.round(innerHeight-r.bottom)].join()})()`);
  await themed('.workspace-split.mod-root .workspace-tab-container { margin: 0 8px 8px 0; }');
  ok('the word count is inside a floating page', (await corner()) === '8,8', await corner());
  await themed('.workspace-split.mod-root .workspace-tab-container { margin: 0 8px 40px 0; }');
  ok('but not when there is a strip for it', (await corner()) === '0,0', await corner());
  await themed('');
  ok('and is in the corner otherwise', (await corner()) === '0,0', await corner());
  await themed('input[type="text"]:is(:hover, :focus, :not(.x)) { border: 2px solid red; background: red; } body.theme-light .workspace-split.mod-root .workspace-tab-header.is-active { z-index: 30; }');
  await ev(`(document.querySelector('.litegral-media-button').click(),1)`);
  await sleep(500);
  ok('one box around the gallery search', await ev(`(()=>{const s=getComputedStyle(document.querySelector('.litegral-media-search input'));return s.borderTopWidth==='0px'&&s.backgroundColor==='rgba(0, 0, 0, 0)'})()`));
  ok('the gallery covers the tabs', await ev(`(()=>{const r=document.querySelector('.mod-root .workspace-tab-header.is-active').getBoundingClientRect();return !!document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.litegral-media')})()`));
  await ev(`(document.querySelector('.litegral-media-button').click(),document.getElementById('fake-theme').remove(),app.changeTheme('obsidian'),1)`);
  await sleep(400);

  // The scrollbar of the tags: only while the cursor is there, beside the rows.
  const bar = () => ev(`(()=>{const e=document.querySelector('.litegral-tags');return[e.scrollHeight>e.clientHeight,e.offsetWidth-e.clientWidth,getComputedStyle(e).getPropertyValue('--litegral-scrollbar')]})()`);
  const move = async (x, y) => { await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(300); };
  await move(900, 400);
  await sleep(500); // it fades
  const away = await bar();
  ok('hidden while the cursor is elsewhere', away[0] && away[1] === 8 && away[2] === 'rgba(0, 0, 0, 0)', away);
  // The fade at the ends of the tags
  const fade = async (top) => { await ev(`(document.querySelector('.litegral-tags').scrollTop=${top},1)`); await sleep(250); return ev(`(()=>{const c=getComputedStyle(document.querySelector('.litegral-tags'));return ['--litegral-fade-top','--litegral-fade-bottom'].map(p=>parseFloat(c.getPropertyValue(p)))})()`); };
  const ends = [await fade(0), await fade(100), await fade(99999)];
  ok('tags fade only where there are more', ends.join('|') === '0,16|16,16|16,0', ends);
  await fade(100); await shot('fade'); await fade(0);
  const height = await ev(`(()=>{const e=document.querySelector('.litegral-tags');e.style.flex='0 0 auto';return [e.scrollHeight,e.clientHeight]})()`); await sleep(250);
  await ev(`(()=>{const e=document.querySelector('.litegral-tags');[...e.children].slice(3).forEach(x=>{x.style.display='none'});return 1})()`); await sleep(250);
  ok('a short list has no fade', (await fade(0)).join() === '0,0', [height, await fade(0)]);
  await ev(`(()=>{const e=document.querySelector('.litegral-tags');e.style.flex='';[...e.children].forEach(x=>{x.style.display=''});return 1})()`); await sleep(250);
  await ev(`(window.FADES=[],document.querySelector('.litegral-tags').addEventListener('transitionend',(e)=>FADES.push([e.propertyName,e.elapsedTime])),1)`);
  await move(80, 400);
  await sleep(300);
  ok('shown on the list', (await bar())[2] !== 'rgba(0, 0, 0, 0)', await bar());
  const fades = await ev('FADES');
  ok('with a short fade', fades.some(([name, time]) => name === '--litegral-scrollbar' && time > 0 && time < 0.2), fades);
  await shot('scrollbar');
  ok('rows as wide as the buttons', await ev(`document.querySelector('.litegral-tag').offsetWidth===document.querySelector('.mod-left-split .mod-top .workspace-tab-header').offsetWidth`));
  const [x, y] = await ev(`(()=>{const r=document.querySelector('.litegral-tags').getBoundingClientRect();return[r.right-4,r.top+20]})()`);
  await move(x, y);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: y + 150, button: 'left', buttons: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y: y + 150, button: 'left', clickCount: 1 });
  await sleep(300);
  ok('can be dragged', (await ev(`document.querySelector('.litegral-tags').scrollTop`)) > 100);
});
