import { EditorSuggest, moment, setIcon } from 'obsidian';
import { syntaxTree } from '@codemirror/language';
import { findH1 } from '../notes.js';

const day = (offset) => moment().add(offset, 'days').format('YYYY-MM-DD');

// What / offers: name, icon, other words that find it, the Markdown or date shown beside it, and what it does.
// The Markdown finds it too, and so do the signs in "short".
// prefix: turns the line into this. block: puts the line's text inside. insert: writes text at the cursor.
// "more" ones only show up when searched for.
const SLASH_ITEMS = [
  { name: 'Heading', icon: 'heading-2', words: 'h2 title section', hint: '##', short: '2', prefix: '## ' },
  { name: 'Small heading', icon: 'heading-3', words: 'h3 subheading subtitle', hint: '###', short: '3', prefix: '### ', more: true },
  { name: 'Smaller heading', icon: 'heading-4', words: 'h4 subheading', hint: '####', short: '4', prefix: '#### ', more: true },
  { name: 'Large heading', icon: 'heading-1', words: 'h1 title', hint: '#', short: '1', prefix: '# ', more: true },
  { name: 'List', icon: 'list', words: 'bullet bulleted unordered ul item', hint: '-', prefix: '- ' },
  { name: 'Numbered list', icon: 'list-ordered', words: 'ordered ol 1', hint: '1.', prefix: '1. ', more: true },
  { name: 'To-do', icon: 'square-check', words: 'task check checkbox', hint: '- [ ]', short: '[]', prefix: '- [ ] ' },
  { name: 'Quote', icon: 'quote', words: 'blockquote citation', hint: '>', quote: true },
  { name: 'Callout', icon: 'message-square-warning', words: 'note info tip warning box', hint: '> [!note]', quote: true, first: '[!note]' },
  { name: 'Code', icon: 'code-xml', words: 'codeblock snippet pre', hint: '```', block: '```' },
  { name: 'Math', icon: 'sigma', words: 'latex equation formula', hint: '$$', block: '$$', more: true },
  { name: 'Table', icon: 'table', words: 'grid columns rows', hint: '', table: true },
  { name: 'Divider', icon: 'minus', words: 'line rule hr separator horizontal', hint: '---', divider: true },
  { name: 'Today', icon: 'calendar', words: 'date now', insert: () => day(0) },
  { name: 'Tomorrow', icon: 'calendar-arrow-up', words: 'date', insert: () => day(1), more: true },
  { name: 'Yesterday', icon: 'calendar-arrow-down', words: 'date', insert: () => day(-1), more: true },
];

const PLAIN_TEXT = { name: 'Plain text', icon: 'type', words: 'paragraph normal clear none', short: '0', plain: true, more: true };

// A line as its quote marks, indent, heading or list mark, and text.
export const LINE_PARTS = /^([ \t]*(?:>[ \t]?)+|)([ \t]*)(#{1,6}[ \t]+|(?:[-*+]|\d+[.)])[ \t]+(?:\[.\][ \t]+)?|)(.*)$/s;

const SLASH = /(?:^|\s)\/((?:[^\s/]+(?: [^\s/]+)?)?)$/;
const NOT_TEXT = /code|math|frontmatter|comment|link|url/i;
const slashKey = (text) => text.toLowerCase().replace(/[\s-]/g, '');

// 0 is the best match, null is none. typed is the query as written, query is its slashKey.
function slashRank({ name, words, hint, short }, typed, query) {
  if (typed === hint || typed === short) return 0;
  if (/^[^\p{L}\p{N}]/u.test(typed)) return [hint, short].some((sign) => sign?.startsWith(typed)) ? 1 : null;
  if (slashKey(name).startsWith(query)) return 0;
  if (words.split(' ').some((word) => word.startsWith(query))) return 1;
  return query.length > 1 && slashKey(name).includes(query) ? 2 : null;
}

// Feature: / opens a short menu that formats the line, or inserts something.
export class SlashMenu extends EditorSuggest {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
    this.dismissed = null; // where Escape closed it, so it stays closed for that /
    this.suggestEl?.addClass('litegral-slash');
    this.scope.register([], 'Escape', () => {
      const { file, start } = this.context;
      this.dismissed = { file, line: start.line, ch: start.ch };
      this.close();
      return false;
    });
    const { keys } = this.scope;
    if (Array.isArray(keys)) keys.unshift(keys.pop()); // the first handler wins, and Obsidian has its own
  }

  onTrigger(cursor, editor, file) {
    if (!this.plugin.isOn('slashMenu') || editor.inTableCell) return null;
    if (this.app.internalPlugins?.getEnabledPluginById?.('slash-command')) return null; // Obsidian's own menu uses / too
    const line = editor.getLine(cursor.line);
    const match = SLASH.exec(line.slice(0, cursor.ch));
    const { dismissed } = this;
    if (!match) {
      if (dismissed?.line === cursor.line) this.dismissed = null;
      return null;
    }
    const start = { line: cursor.line, ch: cursor.ch - match[1].length - 1 };
    if (/^\d/.test(match[1]) && /\d\s*$/.test(line.slice(0, start.ch))) return null; // a fraction, as in 1 /2
    if (dismissed && dismissed.file === file && dismissed.line === start.line && dismissed.ch === start.ch) return null;
    if (/^\s*(?:\||(?:>\s*)+\[!)/.test(line) || this.isTitle(editor, cursor.line) || !this.isText(editor, start)) return null;
    return { start, end: cursor, query: match[1] };
  }

  // The first line of the note, if it is its heading.
  isTitle(editor, n) {
    return editor.getLine(n).startsWith('# ') && !!editor.cm && findH1(editor.cm.state.doc)?.line === n + 1;
  }

  // Not in code, math, properties, comments or links.
  isText(editor, start) {
    if (!editor.cm) return true;
    const { name } = syntaxTree(editor.cm.state).resolveInner(editor.posToOffset(start) + 1, -1);
    return !NOT_TEXT.test(name);
  }

  getSuggestions({ query, editor, start }) {
    const [, quote, , marker] = LINE_PARTS.exec(editor.getLine(start.line).slice(0, start.ch));
    const items = quote || marker ? [PLAIN_TEXT, ...SLASH_ITEMS] : [...SLASH_ITEMS];
    if (query && this.plugin.isOn('templates')) items.push(...this.templates());
    if (!query) return items.filter((item) => !item.more || item === PLAIN_TEXT);
    return items.map((item) => [slashRank(item, query, slashKey(query)), item])
      .filter(([rank]) => rank !== null)
      .sort(([a], [b]) => a - b)
      .map(([, item]) => item);
  }

  // Found by name, and all of them by the word "template".
  templates() {
    const { file } = this.context ?? {};
    return this.plugin.templates.list().filter((one) => one.file !== file)
      .map((one) => ({ name: one.name, icon: 'layout-template', words: `template ${one.name.toLowerCase()}`, hint: 'Template', short: '', template: one.file }));
  }

  renderSuggestion(item, el) {
    el.addClass('litegral-slash-item');
    el.toggleClass('is-template', !!item.template);
    setIcon(el.createSpan('litegral-slash-icon'), item.icon);
    el.createSpan({ cls: 'litegral-slash-name', text: item.name });
    const hint = item.insert ? item.insert() : item.hint;
    if (hint) el.createSpan({ cls: 'litegral-slash-hint', text: hint });
  }

  selectSuggestion(item) {
    const { editor, start, end } = this.context;
    this.close();
    if (item.template) return void this.plugin.create(() => this.plugin.templates.insert(item.template, editor, start, end));
    if (item.insert) {
      const text = item.insert();
      editor.transaction({ changes: [{ from: start, to: end, text }], selection: { from: { line: start.line, ch: start.ch + text.length } } });
      return;
    }
    const n = start.line;
    const line = editor.getLine(n);
    const text = line.slice(0, start.ch) + line.slice(end.ch).trimStart();
    const { lines, row, ch } = this.format(item, text, start.ch, (offset) => editor.getLine(n + offset), n, editor.lineCount());
    editor.transaction({
      changes: [{ from: { line: n, ch: 0 }, to: { line: n, ch: line.length }, text: lines.join('\n') }],
      selection: { from: { line: n + row, ch } },
    });
    if (item.table) this.app.commands.executeCommandById('editor:insert-table'); // goes below the line if it has text
  }

  // The lines that replace the line, and where the cursor goes.
  format(item, text, caret, lineAt, n, count) {
    const [, quote, indent, marker, rest] = LINE_PARTS.exec(text);
    const content = rest.trimEnd();
    const at = Math.min(Math.max(caret - quote.length - indent.length - marker.length, 0), content.length); // within the content
    const before = n > 0 ? lineAt(-1) : null;
    const after = n + 1 < count ? lineAt(1) : null;
    const one = (prefix) => ({ lines: [prefix + content], row: 0, ch: prefix.length + at });

    if (item.plain) return one(marker ? quote : '');
    if (item.prefix) {
      if (item.prefix.startsWith('#')) return one(quote + item.prefix);
      const previous = /^([ \t]*(?:>[ \t]?)*[ \t]*)(\d+)([.)]) /.exec(before ?? '');
      if (item.prefix === '1. ' && previous?.[1] === quote + indent) return one(`${quote}${indent}${Number(previous[2]) + 1}${previous[3]} `);
      return one(quote + indent + item.prefix);
    }
    if (item.quote) {
      const lead = `${quote}${indent}> `;
      if (!item.first) return quote ? one(quote + indent + marker) : one(lead + marker);
      const lines = [lead + item.first, lead + marker + content];
      if (after?.trim() && !after.trimStart().startsWith('>')) lines.push(''); // or the next line would join it
      return { lines, row: 1, ch: lead.length + marker.length + at };
    }
    const kept = content ? [(quote + indent + marker + content), quote.trimEnd()] : [];
    if (item.block) {
      // Text goes into the block; an item of a list keeps it, with the block below as part of the item.
      const lead = quote + indent + (marker && content && !marker.startsWith('#') ? ' '.repeat(marker.length) : '');
      const above = marker ? kept : [];
      return {
        lines: [...above, lead + item.block, lead + (marker ? '' : content), lead + item.block],
        row: above.length + 1,
        ch: lead.length + (marker ? 0 : at),
      };
    }
    if (item.divider) {
      // Straight under text, --- would make a heading of it. On the first line it would start the properties.
      const above = content ? kept : (before === null || before.trim() ? [quote.trimEnd()] : []);
      const lines = [...above, `${quote}---`];
      if (after === null || after.trim()) lines.push(quote);
      return { lines, row: above.length + 1, ch: after === null || after.trim() ? quote.length : 0 };
    }
    return content ? { lines: [quote + indent + marker + content], row: 0, ch: quote.length + indent.length + marker.length + content.length } : { lines: [quote], row: 0, ch: quote.length };
  }
}
