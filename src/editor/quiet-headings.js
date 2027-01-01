import { Component, Menu, editorLivePreviewField } from 'obsidian';
import { isolateHistory } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { EditorState, Prec } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap } from '@codemirror/view';

// The # of the heading at a position: { from, to, end, level }, where "to" is the start of its text. Null in source mode.
function headingMark(state, pos) {
  if (!state.field(editorLivePreviewField, false)) return null;
  const { from, to, text } = state.doc.lineAt(pos);
  const match = /^(#{1,6})[ \t]+/.exec(text);
  if (!match) return null;
  if (/code|math|frontmatter|comment/i.test(syntaxTree(state).resolveInner(from + 1, -1).name)) return null;
  return { from, to: from + match[0].length, end: to, level: match[1].length };
}

// Feature: the # of a heading is hidden, also while the cursor is in it, so the text never moves. The margin shows
// the level of the heading being edited, and clicking that changes it. The file keeps its Markdown.
export class QuietHeadings extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
  }

  onload() {
    this.plugin.addEditorExtension(this, [
      this.marks(),
      EditorState.transactionFilter.of((tr) => this.keepOutside(tr)),
      EditorView.inputHandler.of((view, from, to, text) => this.onInput(view, from, to, text)),
      Prec.highest(keymap.of([
        { key: 'Backspace', run: (view) => this.onBackspace(view) },
        { key: 'Mod-Backspace', run: (view) => this.onBackspace(view) },
        { key: 'Delete', run: (view) => this.onDelete(view) },
        { key: 'Enter', run: (view) => this.onEnter(view) },
        { key: 'ArrowLeft', run: (view) => this.onLeft(view) },
        { key: 'Mod-ArrowLeft', mac: 'Alt-ArrowLeft', run: (view) => this.onLeft(view) },
      ])),
    ]);
  }

  marks(feature = this) {
    class Pill extends WidgetType {
      constructor(level) {
        super();
        this.level = level;
      }
      eq(other) { return other.level === this.level; }
      toDOM(view) {
        const el = createSpan('litegral-heading-pill');
        const label = el.createSpan({ cls: 'litegral-heading-level', text: `H${this.level}` });
        label.addEventListener('mousedown', (evt) => evt.preventDefault()); // the cursor stays
        label.addEventListener('click', () => feature.showMenu(view, label));
        return el;
      }
      ignoreEvent() { return true; }
    }
    const build = (view) => {
      const { state } = view;
      const found = [];
      const { head } = state.selection.main;
      for (const { from, to } of view.visibleRanges) {
        for (let pos = from; pos <= to;) {
          const line = state.doc.lineAt(pos);
          const mark = line.text.startsWith('#') && headingMark(state, line.from);
          if (mark && line.from !== found.at(-1)?.from) {
            const isHere = head >= mark.from && head <= mark.end;
            found.push(Decoration.replace(isHere ? { widget: new Pill(mark.level) } : {}).range(mark.from, mark.to));
          }
          pos = line.to + 1;
        }
      }
      return Decoration.set(found, true);
    };
    return ViewPlugin.fromClass(class {
      constructor(view) { this.draw(view); }
      draw(view) {
        this.tree = syntaxTree(view.state);
        this.isLive = view.state.field(editorLivePreviewField, false);
        this.decorations = build(view);
        // A note opens with its cursor before the #. Setting it again moves it on, see keepOutside.
        const { main } = view.state.selection;
        if (!view.hasFocus || !main.empty || !(main.head < headingMark(view.state, main.head)?.to)) return;
        window.setTimeout(() => {
          if (view.dom.isConnected) view.dispatch({ selection: view.state.selection });
        }, 0);
      }
      update(update) {
        if (update.docChanged || update.selectionSet || update.viewportChanged || update.focusChanged
          || this.tree !== syntaxTree(update.state)
          || this.isLive !== update.state.field(editorLivePreviewField, false)) this.draw(update.view);
      }
    }, {
      decorations: (value) => value.decorations,
      provide: (plugin) => EditorView.atomicRanges.of((view) => view.plugin(plugin)?.decorations ?? Decoration.none),
    });
  }

  // The cursor, or a selection within the heading, never starts inside the hidden part. A selection that goes on
  // past the heading, or of the whole note, has the hidden part too, so deleting it leaves no empty heading.
  keepOutside(tr) {
    if (!tr.selection || tr.docChanged || tr.selection.ranges.length > 1) return tr;
    const { from, to, empty, anchor, head } = tr.selection.main;
    const { doc } = tr.startState;
    if (to > doc.length) return tr;
    const mark = headingMark(tr.startState, from);
    if (!mark || from > mark.to) return tr;
    const isAll = anchor === mark.from && head === doc.length && head > mark.to && !tr.isUserEvent('select.pointer')
      && /^(?:---[ \t]*\n(?:[^]*?\n)?---[ \t]*\n)?\s*$/.test(doc.sliceString(0, mark.from));
    const start = !empty && (to > mark.end || isAll) ? mark.from : mark.to;
    if (from === start || (!empty && to <= mark.to)) return tr;
    return [tr, { selection: { anchor: anchor === from ? start : anchor, head: head === from ? start : head } }];
  }

  // The heading whose text starts at the cursor.
  atStart({ state }) {
    const { main, ranges } = state.selection;
    if (ranges.length > 1 || !main.empty) return null;
    const mark = headingMark(state, main.head);
    return mark && main.head <= mark.to ? mark : null;
  }

  // Changes the level of a heading; 0 makes it a paragraph. One undo step of its own.
  setLevel(view, mark, level) {
    const insert = level ? `${'#'.repeat(level)} ` : '';
    const move = (pos) => Math.max(mark.from + insert.length, pos + insert.length - (mark.to - mark.from));
    const { anchor, head } = view.state.selection.main;
    const isInside = Math.min(anchor, head) >= mark.from && Math.max(anchor, head) <= mark.end;
    view.dispatch({
      changes: { from: mark.from, to: mark.to, insert },
      ...(isInside && { selection: { anchor: move(anchor), head: move(head) } }),
      userEvent: 'input',
      annotations: isolateHistory.of('full'),
    });
    return true;
  }

  onBackspace(view) {
    const mark = this.atStart(view);
    return !!mark && this.setLevel(view, mark, 0);
  }

  // Joining a heading to the line above must not bring its # into view.
  onDelete({ state, dispatch }) {
    const { main, ranges } = state.selection;
    const line = state.doc.lineAt(main.head);
    if (ranges.length > 1 || !main.empty || main.head !== line.to || !line.text || line.to === state.doc.length) return false;
    if (headingMark(state, line.from)?.to > line.to - 1) return false; // an empty heading
    const mark = headingMark(state, line.to + 1);
    if (!mark) return false;
    dispatch(state.update({ changes: { from: line.to, to: mark.to }, userEvent: 'delete.forward' }));
    return true;
  }

  // At the start of a heading, a new line goes above it.
  onEnter(view) {
    const mark = this.atStart(view);
    if (!mark || mark.to === mark.end) return false;
    view.dispatch({ changes: { from: mark.from, insert: view.state.lineBreak }, userEvent: 'input', scrollIntoView: true });
    return true;
  }

  onLeft(view) {
    const mark = this.atStart(view);
    if (!mark) return false;
    if (mark.from > 0) view.dispatch({ selection: { anchor: mark.from - 1 }, userEvent: 'select', scrollIntoView: true });
    return true;
  }

  // Typing ## and a space at the start of a heading changes its level.
  onInput(view, from, to, text) {
    if (text !== ' ' || from !== to) return false;
    const mark = headingMark(view.state, from);
    if (!mark || from <= mark.to) return false;
    const typed = view.state.sliceDoc(mark.to, from);
    if (!/^#{1,6}$/.test(typed)) return false;
    view.dispatch({ changes: { from: mark.from, to: from, insert: `${typed} ` }, selection: { anchor: mark.from + typed.length + 1 }, userEvent: 'input.type' });
    return true;
  }

  showMenu(view, label) {
    const mark = headingMark(view.state, view.posAtDOM(label));
    if (!mark) return;
    const menu = new Menu();
    const add = (title, icon, level) => menu.addItem((item) => item.setTitle(title).setIcon(icon).setChecked(level === mark.level).onClick(() => {
      const now = headingMark(view.state, Math.min(mark.from, view.state.doc.length));
      if (now && level !== now.level) this.setLevel(view, now, level);
      view.focus();
    }));
    for (const level of [1, 2, 3, 4]) add(`Heading ${level}`, `heading-${level}`, level);
    add('Paragraph', 'type', 0);
    this.plugin.showMenuUnder(menu, label);
  }
}
