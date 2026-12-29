globalThis.document ??= { body: { hasClass: (c) => c === 'is-mobile' } };
const assert = require('assert'),
  M = require('module');
global.window = global;
const F = {};
let L = [];
class C {
  register() {}
  registerEvent() {}
}
const orig = M._load;
M._load = (r, ...a) =>
  r === 'obsidian'
    ? {
        Plugin: C,
        Component: C,
        ItemView: C,
        PluginSettingTab: C,
        EditorSuggest: C,
        Modal: C,
        MarkdownView: C,
        editorInfoField: F,
      }
    : r === '@codemirror/view'
      ? { EditorView: { updateListener: { of: (f) => f } } }
      : r.startsWith('@codemirror/')
        ? {}
        : orig(r, ...a);
const { load } = require('./load.cjs');
const { BlankNotes } = load('src/features/blank-notes.js'),
  { isBlank } = load('src/notes.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (const [s, b] of [
  ['', 1],
  ['# ', 1],
  ['#', 1],
  [' \n# \n\n', 1],
  ['# a', 0],
  ['x', 0],
  ['# \nbody', 0],
  ['## ', 1],
  ['- ', 0],
])
  assert.equal(isBlank(s), !!b, JSON.stringify(s));
function setup(store) {
  const h = {},
    disk = new Map(),
    open = new Set(),
    del = [];
  const on = (e, f) => (h[e] ??= []).push(f);
  const st = { v: store };
  let ready;
  const act = { f: null },
    trig = { n: 0 };
  const fire = (e, ...a) => (h[e] || []).forEach((g) => g(...a));
  const go = (f) => {
    act.f = f;
    fire('active-leaf-change');
    fire('file-open', f);
  };
  const app = {
    saveLocalStorage: (k, v) => (st.v = v),
    loadLocalStorage: () => st.v,
    vault: {
      on,
      read: async (f) => disk.get(f),
      cachedRead: async (f) => disk.get(f),
      getFileByPath: (p) => [...disk.keys()].find((f) => f.path === p) ?? null,
      delete: async (f) => {
        del.push(f.path);
        disk.delete(f);
        h.delete.forEach((g) => g(f));
      },
    },
    workspace: {
      on,
      trigger() {
        trig.n++;
      },
      onLayoutReady: (f) => (ready = f),
      getActiveFile: () => act.f,
      iterateAllLeaves: (f) =>
        [...open].forEach((x) =>
          f({
            view: { file: x, getViewData: () => x.view ?? disk.get(x) },
            detach() {
              open.delete(x);
              fire('layout-change');
            },
            getViewState: () => ({ pinned: x.pin, state: { file: x.path } }),
          }),
        ),
    },
  };
  let ls;
  const b = new BlankNotes({ app, addEditorExtension: (c, f) => (ls = f) });
  b.onload();
  const file = (n, t, o = true) => {
    const f = { path: n + '.md', basename: n, extension: 'md' };
    disk.set(f, t);
    if (o) open.add(f);
    return f;
  };
  const type = (f, t, user = true) =>
    ls({
      docChanged: true,
      transactions: [{ isUserEvent: (e) => user && e === 'input' }],
      state: { doc: { toString: () => t }, field: () => ({ file: f }) },
    });
  const close = (f) => {
    open.delete(f);
    fire('layout-change');
  };
  return { trig, go, b, disk, open, del, file, type, fire, close, st, ready: () => ready() };
}
const T = {
  async 'switch tab -> tab closes at once, then file goes'() {
    const s = setup(),
      o = s.file('Other', 'x'),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    s.go(f);
    await wait(1050);
    assert(!s.b.isHidden(f));
    const n0 = s.trig.n;
    s.go(o);
    await wait(20);
    assert(!s.open.has(f) && s.open.has(o) && s.b.isHidden(f) && s.trig.n > n0);
    await wait(650);
    assert.deepEqual(s.del, ['Untitled.md']);
  },
  async 'quick Ctrl+N twice -> only the newest stays'() {
    const s = setup(),
      a = s.file('Untitled', '# ');
    s.b.add(a);
    s.go(a);
    await wait(100);
    const b = s.file('Untitled 1', '# ');
    s.b.add(b);
    s.go(b);
    await wait(20);
    assert(!s.open.has(a) && s.open.has(b));
    await wait(2000);
    assert.deepEqual(s.del, ['Untitled.md']);
  },
  async 'sidebar or other app focus -> kept'() {
    const s = setup(),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    s.go(f);
    await wait(1050);
    s.fire('active-leaf-change');
    await wait(650);
    assert(s.open.has(f) && !s.del.length);
  },
  async 'typed then switch -> tab kept'() {
    const s = setup(),
      o = s.file('Other', 'x'),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    s.go(f);
    await wait(1050);
    s.type(f, '# \nb');
    s.go(o);
    await wait(650);
    assert(s.open.has(f) && !s.del.length);
  },
  async 'unsaved text the plugin did not see typed -> kept'() {
    const s = setup(),
      o = s.file('Other', 'x'),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    s.go(f);
    await wait(1050);
    f.view = '# \npasted';
    s.go(o);
    await wait(650);
    assert(s.open.has(f) && !s.del.length && !s.b.isHidden(f));
  },
  async 'not visited yet -> not closed'() {
    const s = setup(),
      o = s.file('Other', 'x'),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    s.go(o);
    await wait(650);
    assert(s.open.has(f));
  },
  async 'pinned -> kept'() {
    const s = setup(),
      o = s.file('Other', 'x'),
      f = s.file('Untitled', '# ');
    f.pin = true;
    s.b.add(f);
    s.go(f);
    await wait(1050);
    s.go(o);
    await wait(650);
    assert(s.open.has(f) && !s.del.length);
  },
  async 'left blank -> deleted'() {
    const s = setup(),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    s.go(f);
    await wait(5);
    assert(!s.b.isHidden(f), 'card shows while open');
    await wait(1050);
    s.open.delete(f);
    s.go(null);
    await wait(20);
    assert(s.b.isHidden(f), 'card gone at once');
    s.close(f);
    await wait(650);
    assert.deepEqual(s.del, ['Untitled.md']);
    assert.deepEqual(s.st.v, []);
  },
  async 'closed at once -> still deleted later'() {
    const s = setup(),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    s.close(f);
    await wait(600);
    assert.equal(s.del.length, 0);
    await wait(1200);
    assert.equal(s.del.length, 1);
  },
  async 'still open -> kept'() {
    const s = setup(),
      f = s.file('Untitled 2', '# ');
    s.b.add(f);
    await wait(1050);
    s.fire('file-open');
    await wait(650);
    assert.equal(s.del.length, 0);
  },
  async 'typed, disk not saved yet -> kept'() {
    const s = setup(),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    await wait(1050);
    s.type(f, '# \nbody');
    assert(!s.b.isHidden(f));
    s.close(f);
    await wait(650);
    assert.equal(s.del.length, 0);
  },
  async 'on disk has text, editor flag blank -> kept'() {
    const s = setup(),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    await wait(1050);
    s.disk.set(f, '# \ntemplate');
    s.close(f);
    await wait(650);
    assert.equal(s.del.length, 0);
  },
  async 'template insert unhides'() {
    const s = setup(),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    s.disk.set(f, 'tpl');
    s.fire('modify', f);
    await wait(5);
    assert.equal(s.b.notes.get(f).blank, false);
  },
  async 'typed then cleared -> deleted'() {
    const s = setup(),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    s.type(f, '# x');
    s.type(f, '# ');
    assert(!s.b.isHidden(f));
    await wait(1050);
    s.close(f);
    await wait(650);
    assert.equal(s.del.length, 1);
  },
  async 'renamed -> normal note, never deleted'() {
    const s = setup(),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    f.basename = 'Idea';
    f.path = 'Idea.md';
    s.fire('rename', f);
    await wait(1050);
    s.close(f);
    await wait(650);
    assert.equal(s.del.length, 0);
    assert(!s.b.isHidden(f));
  },
  async 'your own blank notes untouched'() {
    const s = setup(),
      mine = s.file('Untitled', '', false),
      f = s.file('Untitled 1', '# ');
    s.b.add(f);
    await wait(1050);
    s.close(f);
    await wait(650);
    assert.deepEqual(s.del, ['Untitled 1.md']);
    assert(s.disk.has(mine));
  },
  async 'reopened during delay -> kept'() {
    const s = setup(),
      f = s.file('Untitled', '# ');
    s.b.add(f);
    await wait(1050);
    s.close(f);
    await wait(200);
    s.open.add(f);
    await wait(500);
    assert.equal(s.del.length, 0);
  },
  async 'restart cleans remembered blanks only'() {
    const s = setup(['Untitled.md', 'Untitled 1.md', 'gone.md']),
      a = s.file('Untitled', '# ', false),
      b = s.file('Untitled 1', '# \ntext', false);
    await s.ready();
    await wait(1700);
    assert.deepEqual(s.del, ['Untitled.md']);
    assert(s.disk.has(b));
  },
};
(async () => {
  let bad = 0;
  await Promise.all(
    Object.entries(T).map(async ([n, f]) => {
      try {
        await f();
        console.log('ok', n);
      } catch (e) {
        bad = 1;
        console.log('FAIL', n, e.message);
      }
    }),
  );
  process.exit(bad);
})();
