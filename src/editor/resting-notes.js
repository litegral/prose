import { Component, MarkdownView, WorkspaceLeaf } from 'obsidian';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { isBlank } from '../notes.js';

const NEW_FOR = 5000; // ms after it was created that opening a note still counts as starting to write

// Feature: a note opens at rest, without a cursor, because most are opened to be read. The keyboard is on the page
// itself, so the arrow keys scroll it. A click or Enter starts writing. From then on the note keeps its cursor, also
// when the user comes back to its tab, until another note takes its place. New and blank notes open ready to type.
export class RestingNotes extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
  }

  onload() {
    const { vault, workspace } = this.app;
    if (document.body.hasClass('is-mobile')) return; // opens notes without a cursor already
    this.writing = new WeakMap(); // editor -> the file being written in it
    this.modes = new WeakMap(); // view -> { file, mode } when last seen
    this.created = new WeakMap(); // file -> when
    this.isOpening = false;
    workspace.onLayoutReady(() => { // before that, every file in the vault is announced as new
      this.registerEvent(vault.on('create', (file) => this.created.set(file, Date.now())));
      // Turned on in the settings: a note that has the cursor keeps it.
      workspace.iterateAllLeaves(({ view }) => {
        const cm = view instanceof MarkdownView && view.editor?.cm;
        if (cm && this.hasCursor(cm)) this.writing.set(cm, view.file);
      });
    });
    for (const name of ['file-open', 'layout-change']) this.registerEvent(workspace.on(name, () => this.noteMode(workspace.getActiveViewOfType(MarkdownView))));
    this.plugin.addEditorExtension(this, [this.listeners(), EditorView.updateListener.of((update) => this.onUpdate(update))]);
    this.patchFocus();
  }

  hasCursor(cm) {
    return cm.dom.ownerDocument.activeElement === cm.contentDOM;
  }

  // Whether the keyboard is on the page of a note, and not in its text.
  isResting(cm) {
    return cm.dom.ownerDocument.activeElement === cm.scrollDOM;
  }

  viewOf(cm) {
    let found = null;
    this.app.workspace.iterateAllLeaves(({ view }) => { if (view instanceof MarkdownView && view.editor?.cm === cm) found = view; });
    return found;
  }

  noteMode(view) {
    if (view?.file) this.modes.set(view, { file: view.file, mode: view.getMode() });
  }

  // Obsidian gives a note the cursor through its tab, whichever way it is opened. Clicks and the command to focus the
  // editor do not pass here.
  patchFocus(feature = this) {
    const proto = WorkspaceLeaf.prototype;
    const original = proto.setEphemeralState;
    let active = true;
    const patched = function (state) {
      const { view } = this;
      if (!active || !state || !(view instanceof MarkdownView) || !view.editor?.cm) return original.call(this, state);
      return feature.open(view, state, () => original.call(this, state));
    };
    proto.setEphemeralState = patched;
    this.register(() => {
      active = false;
      // If another plugin patched on top, leave the chain alone; ours is now a pass-through.
      if (proto.setEphemeralState === patched) proto.setEphemeralState = original;
    });
  }

  open(view, state, go) {
    const { cm } = view.editor;
    if (this.writing.get(cm) !== view.file) this.writing.delete(cm);
    const isWriting = this.startsWriting(view, state);
    this.noteMode(view);
    const hadCursor = this.hasCursor(cm);
    // Let Obsidian finish first, as it also restores the place in the note and marks search results.
    this.isOpening = true;
    let result;
    try {
      result = go();
    } finally {
      this.isOpening = false;
    }
    if (!this.hasCursor(cm)) return result; // a title, a property or a password has it
    if (isWriting) this.writing.set(cm, view.file);
    else if (state.focus || state.cursor || !hadCursor) {
      cm.scrollDOM.focus({ preventScroll: true });
      cm.dom.ownerDocument.getSelection()?.removeAllRanges(); // or typing would still land in the text
    }
    return result;
  }

  startsWriting(view, state) {
    const { file, editor: { cm } } = view;
    if (state.rename || state.focusMetadata || this.writing.get(cm) === file) return true;
    if (this.app.vault.getConfig?.('vimMode')) return true; // its keys need the cursor, also to read
    if (Date.now() - (this.created.get(file) ?? 0) < NEW_FOR) return true;
    const last = this.modes.get(view);
    if (last?.file === file && last.mode === 'preview' && view.getMode() === 'source') return true; // switched to editing
    return isBlank(view.getViewData());
  }

  listeners(feature = this) {
    return ViewPlugin.fromClass(class {
      constructor(cm) {
        this.cm = cm;
        this.onKey = (evt) => feature.onKey(evt, cm);
        this.onFocus = () => {
          const file = !feature.isOpening && feature.viewOf(cm)?.file;
          // A dialog that closes passes through the text on its way back to the page. Only a cursor that stays counts.
          if (file) window.setTimeout(() => { if (feature.hasCursor(cm) && feature.viewOf(cm)?.file === file) feature.writing.set(cm, file); }, 0);
        };
        cm.scrollDOM.addEventListener('keydown', this.onKey);
        cm.contentDOM.addEventListener('focus', this.onFocus);
      }
      destroy() {
        this.cm.scrollDOM.removeEventListener('keydown', this.onKey);
        this.cm.contentDOM.removeEventListener('focus', this.onFocus);
      }
    });
  }

  onKey(evt, cm) {
    if (evt.target !== cm.scrollDOM || evt.defaultPrevented || evt.isComposing || evt.shiftKey || evt.altKey) return;
    const isMod = evt.ctrlKey || evt.metaKey;
    if (evt.key === 'Enter' && !isMod) {
      evt.preventDefault();
      if (!evt.repeat) this.write(cm); // still held down from opening the note
    } else if (evt.key.toLowerCase() === 'a' && isMod) { // to copy the whole note
      evt.preventDefault();
      cm.focus();
      cm.dispatch({ selection: { anchor: 0, head: cm.state.doc.length }, userEvent: 'select' });
    }
  }

  // The cursor goes back to where it was, or to the top of the screen if that is out of sight.
  write(cm) {
    const page = cm.scrollDOM.getBoundingClientRect();
    const at = cm.coordsAtPos(cm.state.selection.main.head);
    if (!at || at.bottom < page.top || at.top > page.bottom) {
      const pos = cm.posAtCoords({ x: cm.contentDOM.getBoundingClientRect().left + 1, y: page.top + 40 }, false);
      cm.dispatch({ selection: { anchor: cm.state.doc.lineAt(pos).from } });
    }
    cm.focus();
  }

  // A command changed the text of a note at rest, such as bold or a template: show where. Obsidian marks what it loads
  // from the disk as "set".
  onUpdate(update) {
    if (!this.isResting(update.view) || !update.transactions.some((tr) => tr.docChanged && !tr.isUserEvent('set'))) return;
    window.setTimeout(() => { if (this.isResting(update.view)) update.view.focus(); }, 0);
  }
}
