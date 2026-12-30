const assert = require('assert');
const { load } = require('./load.cjs');
const { readBase } = load('src/bases/base-filter.js');
const note = (o = {}) => ({ path: 'Books/Dune.md', name: 'Dune.md', basename: 'Dune', ext: 'md', folder: 'Books', tags: new Set(['book', 'book/scifi']), properties: { Status: 'read', rating: 5, kinds: ['a', 'b'], done: true, link: { x: 1 } }, ...o });
const is = (filters, wanted, o) => { const test = readBase({ filters, views: [{ type: 'table' }] }); assert.strictEqual(test && test(note(o)), wanted, JSON.stringify(filters)); };
is({ and: ['file.hasTag("book")'] }, true);
is('file.hasTag("Book", "x")', true);
is('file.hasTag("film")', false);
is('file.inFolder("Books")', true); is('file.inFolder("Boo")', false); is('file.inFolder("Books")', true, { folder: 'Books/Old' });
is('file.folder == "Books"', true); is('file.folder == "Books"', false, { folder: 'Books/Old' });
is('status == "read"', true); is('note.status == "x"', false); is('note["Status"] == "read"', true); is('rating == 5', true); is('done == true', true);
is('kinds.contains("a")', true); is('kinds.containsAll("a", "c")', false); is('file.tags.contains("book")', true); is('file.hasProperty("rating")', true);
is({ and: ['file.hasTag("book")', '!file.hasTag("film")'] }, true);
is({ and: ['file.hasTag("book")', { not: ['status == "read"'] }] }, false);
is({ or: ['file.hasTag("film")', 'file.inFolder("Books")'] }, true);
// not understood: nothing is hidden
for (const one of ['rating > 3', 'file.mtime > now() - "7d"', 'file.hasTag(this.file.name)', 'file.hasLink(this)', 'formula.x == 1', 'file.hasTag("a") && file.hasTag("b")', 'file.hasTag("a") || file.hasTag("b")']) is({ and: ['file.hasTag("book")', one] }, null);
is('link == "x"', undefined);
// not a certain group of notes
is(undefined, null); is({ and: [] }, null); is('file.ext == "md"', null); is('!file.hasTag("x")', null); is({ not: ['file.hasTag("x")'] }, null); is('status != "x"', null); is({ or: ['file.hasTag("book")', 'file.ext == "md"'] }, null);
// filters on the views
const views = (...list) => readBase({ views: list.map((filters) => ({ filters })) });
assert.strictEqual(views('file.hasTag("film")', 'file.hasTag("book")')(note()), true);
assert.strictEqual(views('file.hasTag("book")', undefined), null);
assert.strictEqual(readBase({ filters: 'file.ext == "md"', views: [{ filters: 'file.hasTag("book")' }] })(note()), true);
console.log('ok base filters');
