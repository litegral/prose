import { Component, Platform, editorInfoField } from 'obsidian';
import { Decoration, ViewPlugin } from '@codemirror/view';

const BLOCK = /^\s*(?:>\s*)*(`{3,}|~{3,}|\$\$|%%)/; // starts code, math or a comment

// What the note holds around line n, which is empty or an empty heading. Null inside properties, code, math or a comment.
function readAround(doc, n) {
  let first = 1;
  if (doc.line(1).text.trimEnd() === '---') {
    do first++; while (first <= doc.lines && doc.line(first).text.trimEnd() !== '---');
    first++;
  }
  if (n < first) return null;
  let block = null; // what ends the block we are in
  let isFirst = true; // no text above
  let hasBody = false; // text besides the heading and tags
  for (let i = first; i <= doc.lines && (i <= n || !hasBody); i++) {
    if (i === n) {
      if (block) return null;
      continue;
    }
    const { text } = doc.line(i);
    if (!text.trim()) continue;
    if (!/^#[ \t]/.test(text) && !/^\s*(?:#\S+\s*)+$/.test(text)) hasBody = true;
    if (i > n) continue;
    isFirst = false;
    if (block) {
      if (text.includes(block)) block = null;
      continue;
    }
    const [, start] = BLOCK.exec(text) ?? [];
    if (start && !text.slice(text.indexOf(start) + start.length).includes(start)) block = start;
  }
  return { isFirst, hasBody };
}

// Feature: a faint invitation where the cursor is, so an empty page is easier to start. It is there at once in a new
// note. Further on it waits until the user pauses, so it never shows while someone is writing. It is drawn by
// styles.css from an attribute of the line, and is never part of the text.
export class WritingHints extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
  }

  onload() {
    const draw = (view) => this.draw(view);
    this.plugin.addEditorExtension(this, ViewPlugin.fromClass(class {
      constructor(view) { this.decorations = draw(view); }
      update(update) {
        if (update.docChanged || update.selectionSet || update.focusChanged) this.decorations = draw(update.view);
      }
    }, { decorations: (value) => value.decorations }));
  }

  draw(view) {
    const { state } = view;
    const { main, ranges } = state.selection;
    if (!view.hasFocus || state.readOnly || ranges.length > 1 || !main.empty) return Decoration.none;
    const line = state.doc.lineAt(main.head);
    const isHeading = /^#[ \t]+$/.test(line.text);
    if (line.text && !isHeading) return Decoration.none;
    if (state.field(editorInfoField, false)?.editor?.cm !== view) return Decoration.none; // the cell of a table
    const around = readAround(state.doc, line.number);
    const text = around && this.textFor(state.doc, line.number, isHeading, around);
    if (!text) return Decoration.none;
    const cls = `litegral-hint${isHeading ? ' is-title' : ''}${around.hasBody && !isHeading && !this.plugin.isOn('hintsAlways') ? ' is-late' : ''}`;
    return Decoration.set(Decoration.line({ class: cls, attributes: { 'data-hint': text } }).range(line.from));
  }

  textFor(doc, n, isHeading, { isFirst, hasBody }) {
    if (isHeading) return isFirst ? 'Title' : null;
    // A blank line between two paragraphs is only space.
    if (hasBody && !this.plugin.isOn('hintsAlways') && n < doc.lines && doc.line(n + 1).text.trim()) return null;
    const verb = hasBody ? 'Keep writing' : 'Start writing';
    if (Platform.isMobile) return verb; // the / is hard to reach there, and the bar above the keyboard does the same
    const hasMenu = this.plugin.isOn('slashMenu') || this.app.internalPlugins?.getEnabledPluginById?.('slash-command');
    return hasMenu ? `${verb}, or press / for more` : verb;
  }
}
