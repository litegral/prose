globalThis.document ??= {
  body: { hasClass: (c) => c === 'is-mobile', toggleClass() {}, removeClass() {}, addClass() {} },
};
// An element that takes anything, for the features that draw something when Prose starts.
const anything = new Proxy(function () {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => '' : anything), apply: () => anything, set: () => true });
globalThis.createDiv ??= () => anything;
const assert = require('assert'),
  M = require('module'),
  path = require('path');
class TFile {
  constructor(b, p) {
    this.basename = b;
    this.extension = 'md';
    this.name = b + '.md';
    this.parent = p;
    this.stat = { size: 0 };
    p.children.push(this);
  }
}
class Leaf {
  async openFile(f, s) {
    this.got = s;
  }
}
const origOpen = Leaf.prototype.openFile;
let undo;
const field = {},
  notices = [];
let listener;
const mocks = {
  obsidian: {
    addIcon() {},
    MarkdownView: class {},
    Modal: class {},
    FuzzySuggestModal: class {},
    AbstractInputSuggest: class {},
    Platform: { isMobile: true },
    debounce: (f) => Object.assign(f, { cancel() {} }),
    setIcon() {},
    TFile: class {},
    PluginSettingTab: class {},
    EditorSuggest: class {
      constructor() {
        this.scope = { register() {} };
      }
    },
    Plugin: class {
      register() {}
      addSettingTab() {}
      addChild(c) {
        c.onload();
        return c;
      }
      registerView() {}
      addCommand() {}
      registerEditorSuggest() {}
      registerMarkdownCodeBlockProcessor() {}
      async loadData() {
        return { notesPanelAdded: true, options: { privateNotes: false, tagIcons: false, tagList: false, bases: false, quietHeadings: false, quietProperties: false, writingHints: false, phoneLayout: false, phoneBar: false } };
      }
    },
    Component: class {
      registerEvent() {}
      registerDomEvent() {}
      register(f) {
        if (/openFile/.test(f)) undo = f;
      }
    },
    Notice: class {
      constructor(m) {
        notices.push(m);
      }
    },
    WorkspaceLeaf: Leaf,
    ItemView: class {},
    editorInfoField: field,
  },
  '@codemirror/view': { EditorView: { updateListener: { of: (f) => f } } },
};
const orig = M._load;
M._load = (r, ...a) => mocks[r] || (r.startsWith('@codemirror/') ? {} : orig(r, ...a));
global.window = global;
const Pl = require(path.resolve(__dirname, '../../main.js')).default;
const doc = (s) => {
  const L = s.split('\n');
  return {
    lines: L.length,
    line: (n) => ({ text: L[n - 1], number: n }),
    toString: () => s,
    lineAt: (p) => ({ number: s.slice(0, p).split('\n').length }),
  };
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const h = {};
  let ready;
  const renames = [];
  let view = null;
  const p = new Pl();
  const ev = [];
  p.app = {
    saveLocalStorage() {},
    loadLocalStorage: () => null,
    viewRegistry: { isExtensionRegistered: () => false },
    workspace: {
      trigger: (n, f, x) => {
        if (n.includes('draft')) ev.push(x);
      },
      iterateAllLeaves: () => {},
      updateOptions() {},
      getActiveFile: () => null,
      on: (e, f) => {
        const o = h[e];
        h[e] = o
          ? (...a) => {
              o(...a);
              f(...a);
            }
          : f;
      },
      onLayoutReady: (f) => {
        ready = f;
        f();
      },
      getLeavesOfType: () => [
        {
          view: anything,
          loadIfDeferred: async () => {
            global.loaded = 1;
          },
        },
      ],
      getActiveViewOfType: () => view,
    },
    metadataCache: { on() {}, getTags: () => ({}), getFileCache: () => null },
    vault: { on() {}, getMarkdownFiles: () => [], getFiles: () => [], process: async (f, fn) => (f.data = fn(f.data || '')) },
    fileManager: {
      renameFile: async (f, n) => {
        renames.push(n);
        f.name = n.split('/').pop();
        f.basename = f.name.slice(0, -3);
      },
    },
  };
  p.registerEditorExtension = (f) => {
    (global.ls ??= []).push(...[].concat(f));
    listener = (u) => global.ls.forEach((g) => g(u));
  };
  p.registerEvent = () => {};
  await p.onload();
  const edit = (file, a, b, cur, ev = 'input.type', x = {}) =>
    listener({
      docChanged: a !== b,
      transactions: [{ isUserEvent: (e) => !!ev && (ev === e || ev.startsWith(e + '.')) }],
      startState: { doc: doc(a) },
      state: { doc: doc(b), field: () => ({ file }), selection: { main: { head: cur } } },
      view: { dom: { closest: () => null }, hasFocus: !x.blur },
      focusChanged: !!x.blur,
    });
  const root = { path: '/', children: [] },
    sub = { path: 'a/b', children: [] };
  const t = async (name, b, want, file = new TFile('Untitled', { path: '/', children: [] }), a = '# ', ev) => {
    renames.length = 0;
    edit(file, a, b, b.length, ev);
    await wait(5);
    assert.deepEqual(renames, want, name);
    console.log('ok', name);
  };
  let f = new TFile('Untitled', root);
  {
    const d = new TFile('Untitled', { path: '/', children: [] });
    edit(d, '# ', '# A: b', 6);
    edit(d, '# A: b', '# A: bc', 7);
    edit(d, '# A: bc', '# A: bc\n', 8);
    await wait(5);
    assert.deepEqual(ev, ['A: b', 'A: bc', null]);
    assert.equal(d.basename, 'A - bc');
    ev.length = 0;
    edit(d, '# A', '# ', 2);
    assert.deepEqual(ev, [null]);
    console.log('ok live title events');
  }
  await t('no rename while typing on H1', '# Hello', [], f);
  edit(f, '# Hello', '# Hello\n', 8);
  await wait(5);
  assert.deepEqual(renames, ['Hello.md']);
  console.log('ok Enter renames');
  await t('body edit does nothing', '# Hello\nbody', [], f, '# Hello\n');
  await t('load/sync change ignored', '# Other\nx', [], f, '# Hello\n', null);
  let g = new TFile('Untitled', root);
  await t('duplicate gets number', '# hello\n', ['hello 2.md'], g);
  assert.equal(notices.length, 1);
  await t('subfolder kept', '# X\n', ['a/b/X.md'], new TFile('U', sub));
  await t('frontmatter', '---\nk: v\n---\n# T\n', ['T.md'], undefined, '---\nk: v\n---\n# ');
  await t('illegal chars', '# What: a/b? [[N|al]] *x*\n', ['What - a-b al x.md']);
  await t('H2 names an untitled note', '## X\n', ['X.md']);
  await t('a main heading names any note', '## X\n\n### Z\n', ['X.md'], new TFile('Mine', { path: '/', children: [] }), '## Y\n\n### Z\n');
  await t('one of several headings leaves a chosen name', '## X\n\n## Z\n', [], new TFile('Mine', { path: '/', children: [] }), '## Y\n\n## Z\n');
  await t('first line leaves a chosen name', 'Xy\n', [], new TFile('Mine', { path: '/', children: [] }), 'X\n');
  await t('reserved name', '# CON\n', ['CON note.md']);
  await t('unicode', '# Catatan é 日本\n', ['Catatan é 日本.md']);
  renames.length = 0;
  let k = new TFile('U', { path: '/', children: [] });
  edit(k, '# ', '# Q', 3);
  h['file-open']();
  await wait(5);
  assert.deepEqual(renames, ['Q.md']);
  console.log('ok switching notes flushes');
  renames.length = 0;
  k = new TFile('U', { path: '/', children: [] });
  edit(k, '# ', '# B', 3);
  edit(k, '# B', '# B', 3, null, { blur: 1 });
  await wait(5);
  assert.deepEqual(renames, ['B.md']);
  console.log('ok blur flushes');
  await wait(5);
  assert.equal(global.loaded, 1);
  console.log('ok hidden panel loaded');
  const open = async (n, data, age, s) => {
    const f = new TFile(n, root);
    f.data = data;
    f.stat = { size: data.length, ctime: Date.now() - age - 9000, mtime: Date.now() - age };
    const l = new Leaf();
    await l.openFile(f, s);
    return [f.data, l.got];
  };
  const nw = { active: true, state: { mode: 'source' }, eState: { rename: 'all' } },
    cur = (line, ch) => ({ from: { line, ch }, to: { line, ch } });
  assert.deepEqual(await open('Untitled 3', '', 0, nw), [
    '# ',
    { active: true, state: { mode: 'source' }, eState: { cursor: cur(0, 2), focus: true, focusOnMobile: true } },
  ]);
  assert.deepEqual(await open('Linked', '', 0, { active: true }), [
    '# Linked\n',
    { active: true, eState: { cursor: cur(1, 0), focus: true, focusOnMobile: true } },
  ]);
  assert.equal((await open('Bg', '', 0, { active: false }))[1].eState.cursor, undefined);
  for (const [d, age] of [
    ['body', 0],
    ['', 60000],
  ]) {
    const r = await open('Old', d, age, nw);
    assert.equal(r[0], d);
    assert.equal(r[1], nw);
  }
  undo();
  assert.equal(Leaf.prototype.openFile, origOpen);
  console.log('ok new, linked, background, existing, old-empty, unload');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
