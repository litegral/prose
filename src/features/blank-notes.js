import { Component, editorInfoField } from 'obsidian';
import { EditorView } from '@codemirror/view';
import { BLANK_NOTES } from '../events.js';
import { UNTITLED, isBlank, isUserEdit } from '../notes.js';
import { isLockedText } from '../private-notes/encryption.js';

// Feature: a new untitled note is temporary. If nothing is typed, its card, tab and file
// all disappear once the user moves to another note or tab. Only notes added through add() are ever
// deleted, and only while still untitled, closed, and blank both on disk and in the editor.
export class BlankNotes extends Component {
  constructor(plugin) {
    super();
    this.app = plugin.app;
    this.plugin = plugin;
    this.notes = new Map(); // TFile -> { blank, since, visited, tag, text }
    this.timer = null;
  }

  onload() {
    const { vault, workspace } = this.app;
    this.plugin.addEditorExtension(this, EditorView.updateListener.of((u) => this.onUpdate(u)));
    for (const name of ['file-open', 'active-leaf-change']) {
      this.registerEvent(workspace.on(name, () => {
        // Let Obsidian finish switching before any tab is closed.
        window.setTimeout(() => this.closeLeft(), 0);
        this.sweepSoon();
      }));
    }
    this.registerEvent(workspace.on('layout-change', () => this.sweepSoon()));
    // Once renamed, it is a normal note.
    this.registerEvent(vault.on('rename', (file) => this.forget(file)));
    this.registerEvent(vault.on('delete', (file) => this.forget(file)));
    this.registerEvent(vault.on('modify', (file) => this.onModify(file)));
    this.register(() => {
      window.clearTimeout(this.timer);
      this.notes.clear(); // saved paths stay, for the next start
    });
    workspace.onLayoutReady(() => this.restore());
  }

  // "tag" is one Prose wrote into the note itself, which does not make it less blank. "text" is all of what a
  // template wrote: the note is blank for as long as it is exactly that.
  add(file, { visited = false, tag = null, text = null } = {}) {
    this.notes.set(file, { blank: true, since: Date.now(), visited, tag, text });
    this.changed();
  }

  isBlank(file, text, { tag, text: template } = this.notes.get(file) ?? {}) {
    if (template && text.replace(/\r\n?/g, '\n').trimEnd() === template.trimEnd()) return true;
    const end = `\n#${tag}`;
    const written = text.trimEnd();
    return isBlank(tag && written.endsWith(end) ? written.slice(0, -end.length) : text);
  }

  forget(file) {
    if (this.notes.delete(file)) this.changed();
  }

  // The text of a private note can be read only while it is unlocked. Otherwise its encrypted text counts as not blank.
  async read(file) {
    const raw = await this.app.vault.read(file);
    return isLockedText(raw) ? (await this.plugin.privateNotes.peek(raw).catch(() => null)) ?? raw : raw;
  }

  // Left blank and closed: gone for the user, even though the file is deleted a moment later.
  isHidden(file) {
    const note = this.notes.get(file);
    return !!note && note.blank && note.visited && (note.leaving || !this.leavesOf(file).length);
  }

  // On a phone the note stays open behind the list. A blank one leaves the list at once, and closes when that has
  // slid in: call the result with true then, or with false if the user came straight back.
  leaveFor(file) {
    const note = this.notes.get(file);
    if (!note?.blank) return null;
    note.visited = true;
    note.leaving = true;
    this.app.workspace.trigger(BLANK_NOTES);
    return (isGone) => {
      note.leaving = false;
      if (isGone && this.notes.get(file) === note && note.blank) {
        const leaves = this.leavesOf(file);
        if (leaves.every((leaf) => this.isBlank(file, leaf.view?.getViewData?.() ?? ''))) for (const leaf of leaves) if (!leaf.getViewState().pinned) leaf.detach();
        this.sweepSoon();
      }
      this.app.workspace.trigger(BLANK_NOTES);
    };
  }

  setBlank(file, blank) {
    const note = this.notes.get(file);
    if (!note || note.blank === blank) return;
    note.blank = blank;
    this.changed();
  }

  // Paths are remembered so blank notes left open when Obsidian quits are still cleaned up.
  changed() {
    this.app.saveLocalStorage(BLANK_NOTES, [...this.notes].map(([file, { tag, text }]) => (tag || text ? { path: file.path, tag, text } : file.path)));
    this.app.workspace.trigger(BLANK_NOTES);
  }

  async restore() {
    const saved = this.app.loadLocalStorage(BLANK_NOTES);
    for (const note of Array.isArray(saved) ? saved : []) {
      const { path, tag, text } = typeof note === 'string' ? { path: note } : note;
      const file = this.app.vault.getFileByPath(path);
      if (file && UNTITLED.test(file.basename) && this.isBlank(file, await this.app.vault.read(file), { tag, text })) this.add(file, { visited: true, tag, text });
    }
    this.sweepSoon();
  }

  onUpdate(update) {
    if (!update.docChanged || !this.notes.size || !isUserEdit(update)) return;
    const file = update.state.field(editorInfoField, false)?.file;
    if (this.notes.has(file)) this.setBlank(file, this.isBlank(file, update.state.doc.toString()));
  }

  // Catches text that did not come from typing, such as an inserted template.
  async onModify(file) {
    if (this.notes.get(file)?.blank && !this.isBlank(file, await this.read(file))) this.setBlank(file, false);
  }

  leavesOf(file) {
    const leaves = [];
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view?.file === file || leaf.getViewState().state?.file === file.path) leaves.push(leaf);
    });
    return leaves;
  }

  // Close the tabs of blank notes the user has moved on from. The active file stays the same
  // while a sidebar or another app has focus, so searching or copying text elsewhere is safe.
  closeLeft() {
    const active = this.app.workspace.getActiveFile();
    for (const [file, note] of [...this.notes]) {
      if (file === active) {
        note.visited = true;
        continue;
      }
      if (!note.visited || !note.blank) continue;
      const leaves = this.leavesOf(file);
      if (leaves.some((leaf) => !this.isBlank(file, leaf.view?.getViewData?.() ?? ''))) {
        this.setBlank(file, false);
        continue;
      }
      for (const leaf of leaves) if (!leaf.getViewState().pinned) leaf.detach();
      this.app.workspace.trigger(BLANK_NOTES); // take the card away now
    }
  }

  // The delay lets Obsidian finish saving a note that was just closed.
  sweepSoon() {
    if (!this.notes.size) return;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.sweep(), 500);
  }

  async sweep() {
    for (const [file, note] of [...this.notes]) {
      const canDelete = () => this.notes.get(file) === note && note.blank
        && UNTITLED.test(file.basename) && !this.leavesOf(file).length;
      if (!canDelete()) continue;
      if (Date.now() - note.since < 1000) { // may still be on its way to opening
        this.sweepSoon();
        continue;
      }
      try {
        const text = await this.read(file);
        if (this.isBlank(file, text) && canDelete()) await this.app.vault.delete(file);
      } catch (err) {
        console.error('Prose: could not remove a blank note', err);
      }
    }
  }
}
