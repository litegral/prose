// Drives the temporary Obsidian that run.mjs started.
const get = async () => {
  for (let i = 0; i < 60; i++) {
    try {
      const t = (await (await fetch(`http://127.0.0.1:${process.env.PORT || 9333}/json`)).json()).find(
        (t) => t.type === 'page' && t.url.startsWith('app://'),
      );
      if (t) return t;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('no page');
};
exports.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
exports.connect = async () => {
  const t = await get(),
    ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  let id = 0;
  const wait = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      wait.get(m.id)(m);
      wait.delete(m.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((r) => {
      wait.set(++id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
  // Out of sight, its window never has the focus. The page is told that it has.
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const ev = async (x) => {
    const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
    return r.result.result.value;
  };
  // A vault that is opened for the first time asks whether its plugins can be trusted.
  for (let i = 0; i < 80; i++) {
    const isReady = await ev(
      `(() => { [...document.querySelectorAll('button')].find((b) => /trust author/i.test(b.innerText))?.click(); return !!window.app?.plugins?.plugins?.['prose-by-litegral']; })()`,
    ).catch(() => false);
    if (isReady) break;
    await exports.sleep(250);
  }
  // Trusting them opens the settings in a window of its own, a moment later. Dialogs would open there.
  for (let i = 0, calm = 0; i < 40 && calm < 6; i++) {
    const isCalm = await ev(
      `(() => { const calm = activeDocument === document && !app.setting?.isOpen; if (!calm) { app.setting?.close?.(); window.focus(); window.activeWindow = window; window.activeDocument = document; } return calm; })()`,
    ).catch(() => false);
    calm = isCalm ? calm + 1 : 0;
    await exports.sleep(250);
  }
  return { send, ev, close: () => ws.close() };
};
