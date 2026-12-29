const assert = require('assert'),
  M = require('module');
const orig = M._load;
M._load = (r, ...a) =>
  r === 'obsidian'
    ? {
        Plugin: class {},
        Component: class {},
        ItemView: class {},
        PluginSettingTab: class {},
        EditorSuggest: class {},
        Modal: class {},
        MarkdownView: class {},
      }
    : r.startsWith('@codemirror/')
      ? {}
      : orig(r, ...a);
const { load } = require('./load.cjs');
const p = load('src/note-list/preview.js').toPreview;
for (const [i, o] of [
  ['# T\nHello', 'Hello'],
  ['---\na: b\n---\n\n# T\n\nBody **bold** and *it* _x_', 'Body bold and it x'],
  ['---\n---\n# T\nB', 'B'],
  ['# ', ''],
  ['', ''],
  ['No heading', 'No heading'],
  ['# T\r\n\r\nWin\r\nline', 'Win line'],
  ['# T\n- [ ] do\n- [x] done\n1. one', 'do done one'],
  ['# T\n> [!note]+ Hi\n> quoted', 'Hi quoted'],
  ['# T\nsee [[A/B|alias]] [[C]] [w](http://x.y) ![[i.png]]![a](b.png)', 'see alias C w'],
  ['# T\n## Sub\ntext #tag snake_case_name 2 * 3 * 4', 'Sub text #tag snake_case_name 2 * 3 * 4'],
  ['# T\n```js\nlet a\n```\n---\nend', 'let a end'],
  ['# T\n%%hid\nden%%shown <!-- c -->x', 'shown x'],
  ['# T\n==hi== ~~no~~ `code`', 'hi no code'],
  ['---\nnot frontmatter', 'not frontmatter'],
  ['# T\nBought:\n\n| Fruit | Price |\n| :-- | --: |\n| [[A\\|Apple]] | **3** |\n| | x\\|y |\n\nafter', 'Bought: Fruit, Price · Apple, 3 · x|y after'],
  ['# T\r\na | b\r\n--- | ---\r\n1 | 2', 'a, b · 1, 2'],
  ['# T\n> | a | b |\n> |---|---|\n> | 1 | 2 |', 'a, b · 1, 2'],
  ['# T\nthis | that\nmore', 'this | that more'],
])
  assert.equal(p(i), o, JSON.stringify(i));
const t = Date.now();
p('# T\n' + '*a _b [x '.repeat(200000));
assert(Date.now() - t < 500, 'slow');
console.log('ok previews');
