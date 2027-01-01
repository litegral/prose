import { Component, Keymap, Menu, Platform } from 'obsidian';
import { DeleteModal, deleteFiles, countFiles } from './delete-dialog.js';

const BY_MOUSE = 'is-by-mouse'; // on the list

// Several notes selected in the list. Shift+click selects up to a note, Alt+click adds or removes one, as in
// Obsidian's own file list. Selecting never opens a note.
export class NoteSelection extends Component {
  constructor(view) {
    super();
    this.view = view;
    this.app = view.app;
    this.files = new Set();
    this.anchor = null; // where a range starts
    this.base = new Set(); // what was selected besides the range
  }

  onload() {
    const { contentEl } = this.view;
    this.registerDomEvent(contentEl, 'mousedown', (evt) => {
      contentEl.addClass(BY_MOUSE); // holding Shift counts as using the keyboard, which would outline the card
      if (evt.button === 0 && (evt.shiftKey || evt.altKey) && evt.target.closest('.litegral-note-card')) evt.preventDefault(); // no text selection
    });
    this.registerDomEvent(contentEl, 'click', (evt) => {
      if (!evt.target.closest('.litegral-note-card, button')) this.clear();
    });
    this.registerDomEvent(contentEl, 'keydown', (evt) => this.onKey(evt));
    this.registerEvent(this.app.workspace.on('file-open', () => this.clear()));
  }

  // Whether the click was for selecting. Ctrl or Cmd opens a new tab instead.
  onClick(evt, file) {
    if (Keymap.isModEvent(evt) || !(evt.shiftKey || evt.altKey)) {
      this.clear();
      this.anchor = file;
      return false;
    }
    if (evt.shiftKey) {
      this.startFrom(this.app.workspace.getActiveFile() ?? file);
      this.extendTo(file);
    } else {
      const files = new Set(this.files);
      if (!files.delete(file)) files.add(file);
      this.anchor = file;
      this.base = new Set(files);
      this.set(files);
    }
    this.view.cards.get(file)?.el.focus({ preventScroll: true });
    return true;
  }

  onKey(evt) {
    if (!['Shift', 'Alt', 'Control', 'Meta'].includes(evt.key)) this.view.contentEl.removeClass(BY_MOUSE);
    const focused = [...this.view.cards].find(([, { el }]) => el === evt.target)?.[0];
    if (!focused || evt.isComposing) return;
    const isMod = Keymap.isModifier(evt, 'Mod');
    const isDelete = evt.key === 'Delete' || (Platform.isMacOS && isMod && evt.key === 'Backspace');
    if (evt.key === 'ArrowUp' || evt.key === 'ArrowDown') {
      if (isMod || evt.altKey) return;
      const { files } = this.view;
      const next = files[files.indexOf(focused) + (evt.key === 'ArrowUp' ? -1 : 1)];
      if (next && evt.shiftKey) {
        if (!this.files.size) this.anchor = focused;
        this.startFrom(focused);
        this.extendTo(next);
      } else if (next) {
        this.clear();
        this.anchor = next;
      }
      if (next) this.view.focusCard(next);
    } else if (isMod && !evt.shiftKey && !evt.altKey && evt.key.toLowerCase() === 'a') {
      this.anchor = focused;
      this.base = new Set();
      this.set(new Set(this.view.files));
    } else if (evt.key === 'Escape' && this.files.size) {
      this.clear();
    } else if (isDelete && this.files.size) {
      this.delete();
    } else {
      return;
    }
    evt.preventDefault();
    evt.stopPropagation();
  }

  // Keeps the start of the range while it is still in the list.
  startFrom(file) {
    const { files } = this.view;
    if (files.includes(this.anchor)) return;
    this.anchor = files.includes(file) ? file : null;
    this.base = new Set();
  }

  extendTo(file) {
    const { files } = this.view;
    this.anchor ??= file;
    const [from, to] = [files.indexOf(this.anchor), files.indexOf(file)].sort((a, b) => a - b);
    this.set(new Set([...this.base, ...files.slice(from, to + 1)]));
  }

  set(files) {
    this.files = files;
    this.draw();
  }

  clear() {
    this.anchor = null;
    this.base = new Set();
    if (this.files.size) this.set(new Set());
  }

  // Forgets what the list no longer shows, so nothing out of sight is moved or deleted.
  prune(shown) {
    for (const file of this.files) if (!shown.has(file)) this.files.delete(file);
    for (const file of this.base) if (!shown.has(file)) this.base.delete(file);
  }

  draw() {
    for (const [file, { el }] of this.view.cards) {
      const isSelected = this.files.has(file);
      if (el.hasClass('is-selected') === isSelected) continue;
      el.toggleClass('is-selected', isSelected);
      if (isSelected) el.setAttr('aria-pressed', 'true');
      else el.removeAttribute('aria-pressed');
    }
  }

  // In the order of the list.
  sorted() {
    return this.view.files.filter((file) => this.files.has(file));
  }

  // The menu of all selected notes. False if the card's own menu should open.
  showMenu(evt, file) {
    if (!this.files.has(file)) this.clear();
    if (this.files.size < 2) return false;
    const files = this.sorted();
    const menu = new Menu();
    this.app.workspace.trigger('files-menu', menu, files, 'file-explorer-context-menu', null);
    // Obsidian's own Delete asks again for every file. Its item is reused, so there are not two.
    const own = menu.items?.find?.((item) => item.section === 'danger' && item.iconEl?.querySelector('.lucide-trash-2'));
    const fill = (item) => item.setSection('danger').setTitle(`Delete ${countFiles(files)}`).setIcon('trash-2').onClick(() => this.delete());
    if (own) fill(own);
    else menu.addItem(fill);
    menu.showAtMouseEvent(evt);
    return true;
  }

  delete() {
    const files = this.sorted();
    const { fileManager, vault } = this.app;
    if (files.length === 1 && typeof fileManager.promptForDeletion === 'function') {
      fileManager.promptForDeletion(files[0]);
      return;
    }
    const at = this.view.files.indexOf(files[0]);
    const wasInList = this.view.contentEl.contains(document.activeElement);
    const run = async (others = []) => {
      await this.view.plugin.create(() => deleteFiles(this.app, [...files, ...others]));
      this.clear();
      this.view.refresh();
      const next = this.view.files[Math.min(at, this.view.files.length - 1)];
      // The keyboard goes on from there. Obsidian may have opened another note, and the next key would change it.
      if (next && wasInList) window.setTimeout(() => this.view.focusCard(next), 50);
    };
    const asks = typeof vault.getConfig !== 'function' || vault.getConfig('promptDelete') !== false;
    if (asks) new DeleteModal(this.app, files, run).open();
    else run(DeleteModal.extras(this.app, files).always);
  }
}
