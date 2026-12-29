const { connect, sleep } = require('./cdp.cjs');
const fs = require('fs');
exports.sleep = sleep;
exports.fs = fs;
exports.run = (name, limit, fn) => {
  setTimeout(() => {
    console.log('TIMEOUT');
    process.exit(1);
  }, limit);
  (async () => {
    let c = await connect();
    const ready = async () => {
      for (let i = 0; i < 100; i++) {
        if (
          await Promise.race([
            c
              .ev(
                `(()=>{const b=[...document.querySelectorAll('button')].find(b=>/trust author/i.test(b.innerText));if(b)b.click();return !!(window.app?.workspace?.layoutReady&&app.plugins.plugins['prose-by-litegral'])})()`,
              )
              .catch(() => 0),
            sleep(2000),
          ])
        )
          return;
        await sleep(250);
      }
      throw Error('not ready');
    };
    await ready();
    await sleep(1200);
    await c.ev(
      `(app.setting?.close?.(),window.ERR=[],['error','warn'].forEach(k=>{const f=console[k];console[k]=(...a)=>{ERR.push(k+': '+a.map(x=>x?.stack||String(x)).join(' ').slice(0,300));f(...a)}}),addEventListener('error',e=>ERR.push('uncaught '+e.message)),addEventListener('unhandledrejection',e=>ERR.push('rejection '+(e.reason?.stack||e.reason))),1)`,
    );
    const r = (n, v) => console.log('- ' + n + ':', typeof v === 'string' ? v : JSON.stringify(v));
    const shot = async (n, clip) => {
      const x = await Promise.race([
        c.send('Page.captureScreenshot', clip ? { clip: { ...clip, scale: 1 } } : {}),
        sleep(6000),
      ]);
      if (x) fs.writeFileSync('aud-' + n + '.png', Buffer.from(x.result.data, 'base64'));
      else r('no screenshot', n);
    };
    const api = {
      get c() {
        return c;
      },
      ev: (x) => c.ev(x),
      r,
      shot,
      reconnect: async () => {
        c = await connect();
        await ready();
        await sleep(1200);
      },
      P: `app.plugins.plugins['prose-by-litegral']`,
      V: `app.workspace.getMostRecentLeaf().view`,
      vault: 'aud/' + name + '/vault/',
    };
    try {
      await fn(api);
    } catch (e) {
      console.log('PROBE ERROR', String(e.stack || e).slice(0, 700));
    }
    try {
      console.log('console:', JSON.stringify([...new Set(await c.ev('window.ERR||[]'))].slice(0, 8)));
    } catch {}
    c.send('Browser.close');
    await sleep(1000);
    process.exit();
  })().catch((e) => {
    console.log('ERR', String(e).slice(0, 400));
    process.exit(1);
  });
};
