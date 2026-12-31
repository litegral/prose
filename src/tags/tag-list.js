import { Component, Platform, debounce, setIcon } from 'obsidian';
import { LIST_HEADING, PRIVATE_KEYS, TAG_FILTER } from '../events.js';
import { NOTES_VIEW } from '../note-list/notes-view.js';
import { templateCheck } from '../notes.js';
import { noteTags } from './note-tags.js';
import { RenameTagModal } from './tag-rename.js';

// Lists under Notes. Each shows only while something belongs in it. A tag cannot have a colon, so the keys never clash.
export const TODO = 'is:todo';
export const PRIVATE = 'is:private';
export const BASE_LIST = 'is:bases';
const LISTS = new Map([[TODO, ['To-do', 'square-check']], [PRIVATE, ['Private', 'lock']], [BASE_LIST, ['Bases', 'layout-list']]]); // key -> name, icon

export const OPEN_TAGS = 'prose:open-tags'; // remembered per device
const FOLDED_LISTS = 'prose:folded-lists'; // the same
const SEEN_LISTS = 'prose:seen-lists'; // the same

// Feature: all tags in the navbar, under the panel buttons. Clicking one shows only its notes in
// the Notes panel; clicking Notes shows every note again.
export class TagList extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
    this.workspace = plugin.app.workspace;
    this.tags = new Map(); // lowercase tag -> name
    this.lists = []; // keys of the lists that show
    this.current = null; // lowercase tag, or the key of a list
    this.added = new Set(); // notes created while filtering stay listed, though not tagged yet
    this.finished = new Set(); // new notes, and ones that were in To-do: listed there while open, even without a task
    this.open = new Set(this.app.loadLocalStorage(OPEN_TAGS) ?? []); // lowercase tags whose nested tags show
  }

  // The name of the tag whose notes the user is looking at.
  shown() {
    if (!this.current) return null;
    const isVisible = this.workspace.getLeavesOfType(NOTES_VIEW).some(({ view }) => view.containerEl.isShown());
    return (isVisible && this.tags.get(this.current)) || null;
  }

  includes(file) {
    if (!this.current) return true;
    if (this.current === BASE_LIST) return file.extension === 'base';
    if (this.current === PRIVATE) return this.plugin.privateNotes.files.has(file);
    if (this.current !== TODO) return this.added.has(file) || noteTags(this.app, file).has(this.current);
    if (!this.hasTodo(file)) return this.finished.has(file) && this.workspace.getActiveFile() === file;
    this.finished.add(file);
    return true;
  }

  // Whether a note has a task that is not done or cancelled.
  hasTodo(file) {
    return !!this.app.metadataCache.getFileCache(file)?.listItems?.some(({ task }) => task && !/[x-]/i.test(task));
  }

  // The name and icon of the list being looked at, for the heading above the notes.
  currentList() {
    return LISTS.get(this.current) ?? null;
  }

  emptyText() {
    return this.current === TODO ? 'All done' : 'No notes yet';
  }

  onload() {
    const { vault, metadataCache } = this.app;
    this.el = createDiv('litegral-tags');
    this.listsEl = createDiv('litegral-lists');
    this.createListsArrow();
    const queueUpdate = debounce(() => this.update(), 150);
    this.queueUpdate = queueUpdate;
    for (const name of ['changed', 'deleted', 'resolved']) {
      this.registerEvent(metadataCache.on(name, queueUpdate));
    }
    this.registerEvent(this.workspace.on(PRIVATE_KEYS, queueUpdate));
    this.registerEvent(vault.on('create', (file) => {
      if (!this.current) return;
      this.added.add(file);
      this.finished.add(file);
      this.latest = { file, time: Date.now() }; // Windows can give a new file the creation time of a deleted one
    }));
    // A normal note made while looking at the private ones is not in that list, so go back to all notes. The same goes
    // for the bases, but not for a note that was made in a base and is opened later.
    this.registerEvent(this.workspace.on('file-open', (file) => {
      const isNew = this.added.has(file) && (this.current === PRIVATE || (this.current === BASE_LIST && this.latest?.file === file && Date.now() - this.latest.time < 3000));
      if (isNew && !this.includes(file)) this.select(null);
    }));
    this.registerDomEvent(document, 'click', (evt) => {
      const leaves = this.workspace.getLeavesOfType(NOTES_VIEW);
      if (this.current && !this.listsArrow.contains(evt.target) && leaves.some((leaf) => leaf.tabHeaderEl?.contains(evt.target))) this.select(null);
    }, { capture: true });
    if (Platform.isMobile) { // the sheet in mobile/list-sheet.js shows the rows instead
      this.listsFolded = false;
      this.workspace.onLayoutReady(() => this.update());
      this.register(() => queueUpdate.cancel());
      return;
    }
    // The top panel group can be replaced when panels are moved around. Obsidian also takes out what it does not
    // know when it arranges the panel buttons, so this puts the lists back before that is ever drawn.
    let buttons = null;
    const observer = new MutationObserver(() => placeLists());
    const placeLists = () => {
      const notes = buttons?.querySelector(':scope > .workspace-tab-header[data-type="litegral-notes"]');
      if (!notes) {
        this.listsEl.remove();
        this.listsArrow.remove();
        return;
      }
      if (notes.nextElementSibling !== this.listsEl) notes.after(this.listsEl);
      if (this.listsArrow.parentElement !== notes) notes.append(this.listsArrow);
    };
    const place = () => {
      const nav = this.workspace.leftSplit?.containerEl
        ?.querySelector('.workspace-tabs.mod-top > .workspace-tab-header-container');
      if (nav && this.el.parentElement !== nav) nav.append(this.el);
      const found = nav?.querySelector(':scope > .workspace-tab-header-container-inner') ?? null;
      if (found !== buttons) {
        observer.disconnect();
        buttons = found;
        if (buttons) observer.observe(buttons, { childList: true });
      }
      placeLists();
    };
    this.registerEvent(this.workspace.on('layout-change', place));
    this.workspace.onLayoutReady(() => {
      place();
      this.update();
    });
    this.register(() => {
      queueUpdate.cancel();
      observer.disconnect();
      this.el.remove();
      this.listsEl.remove();
      this.listsArrow.remove();
    });
  }

  // Keeps the list as it is while many notes change.
  async hold(action) {
    this.isHeld = true;
    try {
      await action();
    } finally {
      this.isHeld = false;
      this.update();
    }
  }

  update() {
    if (this.isHeld) return;
    const tags = new Map();
    const found = new Set();
    const isTemplate = templateCheck(this.app);
    const { privateNotes, bases } = this.plugin;
    if (bases.files().length) found.add(BASE_LIST);
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (isTemplate(file)) continue;
      if (!found.has(TODO) && this.hasTodo(file)) found.add(TODO);
      if (this.plugin.isOn('privateNotes') && privateNotes.files.has(file)) found.add(PRIVATE);
      for (const [key, name] of noteTags(this.app, file)) if (!tags.has(key)) tags.set(key, name);
    }
    // Comparing part by part keeps nested tags right under their parent.
    const sorted = [...tags].map(([key, name]) => [key, name, key.split('/')]).sort(([, , a], [, , b]) => {
      const i = a.findIndex((part, n) => part !== b[n]);
      return i < 0 ? a.length - b.length : i >= b.length ? 1 : a[i].localeCompare(b[i], undefined, { numeric: true });
    });
    const same = sorted.map(([, name]) => name).join() === [...this.tags.values()].join();
    this.tags = new Map(sorted);
    // To-do stays while it is looked at, to say that everything is done.
    const lists = this.plugin.isOn('smartLists')
      ? [...LISTS.keys()].filter((key) => found.has(key) || (key === TODO && this.current === TODO)) : [];
    if (lists.join() !== this.lists.join()) {
      this.lists = lists;
      this.renderLists();
    }
    // While Obsidian is still reading the vault, it does not know the tags yet.
    const { initialized = true, inProgressTaskCount = 0 } = this.app.metadataCache;
    const isEmpty = !tags.size && initialized && !inProgressTaskCount;
    if (!same || isEmpty !== this.isEmpty) {
      this.isEmpty = isEmpty;
      this.render();
      this.plugin.tagIcons.redrawNotes();
    }
    if (this.current && !tags.has(this.current) && !lists.includes(this.current)) this.select(null); // its last use was removed
  }

  render() {
    if (!this.el) return;
    const { scrollTop } = this.el;
    this.el.empty();
    if (this.isEmpty) this.el.createDiv({ cls: 'litegral-tags-empty', text: 'No tags yet. Type #idea in a note to add one.' });
    const parents = new Set([...this.tags.keys()].filter((key) => key.includes('/')).map((key) => key.slice(0, key.lastIndexOf('/'))));
    for (const [key, name] of this.tags) {
      const parts = name.split('/');
      const isParent = parents.has(key);
      const row = this.el.createDiv({
        cls: 'litegral-tag',
        attr: { role: 'button', tabindex: '0', title: `#${name}`, 'data-tag': key },
      });
      row.style.setProperty('--depth', parts.length - 1);
      setIcon(row.createDiv('litegral-tag-icon'), this.plugin.tagIcons.find(name) ?? 'hash');
      row.addEventListener('contextmenu', (evt) => this.showMenu(key, evt));
      row.createDiv({ cls: 'litegral-tag-name', text: parts[parts.length - 1] });
      row.addEventListener('mousedown', (evt) => evt.preventDefault()); // a click leaves the focus in the note
      row.addEventListener('click', () => this.click(key, isParent));
      row.addEventListener('keydown', (evt) => this.onKey(evt, key, isParent));
      if (!isParent) continue;
      const arrow = row.createDiv('litegral-tag-arrow');
      setIcon(arrow, 'chevron-right');
      arrow.addEventListener('click', (evt) => {
        evt.stopPropagation();
        this.setOpen(key, !this.open.has(key));
      });
    }
    this.parents = parents;
    this.el.scrollTop = scrollTop;
    this.plugin.tagIcons.remember([...this.tags.keys()]);
    this.fold();
    this.markCurrent();
    this.workspace.trigger(LIST_HEADING);
  }

  // At the end of the Notes button. It folds the lists without opening the panel.
  createListsArrow() {
    this.listsArrow = createDiv({ cls: 'litegral-tag-arrow litegral-lists-arrow', attr: { role: 'button', tabindex: '0' } });
    setIcon(this.listsArrow, 'chevron-right');
    this.listsArrow.addEventListener('mousedown', (evt) => {
      evt.preventDefault(); // a click leaves the focus in the note
      evt.stopPropagation(); // and does not press the button it is in
    });
    this.listsArrow.addEventListener('click', (evt) => {
      evt.stopPropagation();
      this.foldLists(!this.listsFolded);
    });
    this.listsArrow.addEventListener('keydown', (evt) => {
      const actions = {
        Enter: () => this.foldLists(!this.listsFolded),
        ' ': () => this.foldLists(!this.listsFolded),
        ArrowLeft: () => this.foldLists(true),
        ArrowRight: () => (this.listsFolded ? this.foldLists(false) : this.listsEl.firstElementChild?.focus()),
        ArrowDown: () => this.shownRows()[0]?.focus(),
      };
      if (!Object.hasOwn(actions, evt.key)) return;
      evt.preventDefault();
      evt.stopPropagation();
      actions[evt.key]();
    });
    this.foldLists(!!this.app.loadLocalStorage(FOLDED_LISTS), false);
  }

  foldLists(folded, save = true) {
    this.listsFolded = folded;
    if (save) this.app.saveLocalStorage(FOLDED_LISTS, folded || null);
    this.listsArrow.setAttrs({ 'aria-expanded': String(!folded), 'aria-label': folded ? 'Unfold' : 'Fold' });
    this.markCurrent();
  }

  // Rows that stay are left alone, so only a new one slides in and the focus is kept.
  renderLists() {
    if (!this.listsEl) return;
    const rows = new Map([...this.listsEl.children].map((row) => [row.dataset.tag, row]));
    for (const [key, row] of rows) if (!this.lists.includes(key)) row.remove();
    this.listsArrow.toggle(this.lists.length > 0);
    // Someone who folded one list has not met the other yet, so each unfolds them once, the first time it ever shows.
    const seen = this.app.loadLocalStorage(SEEN_LISTS) ?? [];
    const unseen = this.lists.filter((key) => !seen.includes(key));
    if (unseen.length) {
      this.app.saveLocalStorage(SEEN_LISTS, [...seen, ...unseen]);
      if (this.listsFolded) this.foldLists(false);
    }
    this.lists.forEach((key, i) => {
      if (rows.has(key)) return;
      const [name, icon] = LISTS.get(key);
      const row = createDiv({ cls: 'litegral-list-row', attr: { role: 'button', tabindex: '0', 'data-tag': key } });
      setIcon(row.createDiv('litegral-tag-icon'), icon);
      row.createDiv({ cls: 'litegral-tag-name', text: name });
      row.addEventListener('mousedown', (evt) => evt.preventDefault()); // a click leaves the focus in the note
      row.addEventListener('click', () => this.show(key));
      row.addEventListener('keydown', (evt) => this.onKey(evt, key, false));
      this.listsEl.insertBefore(row, this.listsEl.children[i] ?? null);
    });
    this.markCurrent();
    this.workspace.trigger(LIST_HEADING);
  }

  // A parent opens along with its notes. Clicking it again folds it.
  async click(key, isParent) {
    if (isParent) this.setOpen(key, this.shown()?.toLowerCase() !== key || !this.open.has(key));
    await this.show(key);
  }

  async show(key) {
    if (this.current !== key) this.select(key);
    await this.plugin.notesPanel.show();
  }

  onKey(evt, key, isParent) {
    const rows = this.shownRows();
    const i = rows.indexOf(evt.currentTarget);
    const isOpen = this.open.has(key);
    const actions = {
      Enter: () => this.click(key, isParent),
      ' ': () => this.click(key, isParent),
      ArrowDown: () => rows[i + 1]?.focus(),
      ArrowUp: () => rows[i - 1]?.focus(),
      ArrowRight: () => (isParent && !isOpen ? this.setOpen(key, true) : isParent && rows[i + 1]?.focus()),
      ArrowLeft: () => (LISTS.has(key) ? (this.foldLists(true), this.listsArrow.focus()) : isParent && isOpen ? this.setOpen(key, false)
        : rows.find((row) => row.dataset.tag === key.slice(0, Math.max(0, key.lastIndexOf('/'))))?.focus()),
    };
    if (!Object.hasOwn(actions, evt.key)) return;
    evt.preventDefault();
    actions[evt.key]();
  }

  setOpen(keys, open) {
    for (const key of [keys].flat()) {
      if (open) this.open.add(key);
      else this.open.delete(key);
    }
    this.app.saveLocalStorage(OPEN_TAGS, [...this.open]);
    this.fold();
    this.markCurrent();
  }

  rows() {
    return [...this.el.querySelectorAll('.litegral-tag')];
  }

  allRows() {
    return [...this.listsEl.children, ...this.rows()];
  }

  // Everything the arrow keys go through, from top to bottom.
  shownRows() {
    return [...this.listsEl.children, ...this.rows()].filter((row) => row.offsetParent && !row.hasClass('is-folded'));
  }

  // Shows a nested tag only if all its parents are open.
  fold() {
    for (const row of this.rows()) {
      const parts = row.dataset.tag.split('/');
      row.toggleClass('is-folded', parts.some((part, i) => i > 0 && !this.open.has(parts.slice(0, i).join('/'))));
      if (this.parents.has(row.dataset.tag)) row.setAttr('aria-expanded', String(this.open.has(row.dataset.tag)));
    }
  }

  showMenu(key, evt) {
    const name = this.tags.get(key);
    this.plugin.tagIcons.showMenu(name, evt, (menu) => {
      menu.addItem((item) => item.setTitle('New note here').setIcon('square-pen').onClick(async () => {
        await this.show(key);
        await this.plugin.newNote();
      }));
      menu.addItem((item) => item.setTitle('Rename').setIcon('pencil').onClick(() => new RenameTagModal(this.plugin, name).open()));
      if (!this.parents.size) return;
      const isAnyOpen = [...this.parents].some((parent) => this.open.has(parent));
      menu.addItem((item) => item.setTitle(isAnyOpen ? 'Fold all tags' : 'Unfold all tags')
        .setIcon(isAnyOpen ? 'chevrons-down-up' : 'chevrons-up-down')
        .onClick(() => this.setOpen([...this.parents], !isAnyOpen)));
    });
  }

  select(key) {
    this.current = key;
    this.added.clear();
    this.finished.clear();
    this.markCurrent();
    this.workspace.trigger(TAG_FILTER);
    if (key !== TODO && this.lists.includes(TODO)) this.queueUpdate?.(); // it goes if nothing is left to do
  }

  markCurrent() {
    if (!this.el) return;
    // With the lists folded, Notes is the one marked.
    this.el.toggleClass('is-filtering', this.current !== null && !(this.listsFolded && LISTS.has(this.current)));
    for (const row of this.listsEl.children) row.toggleClass('is-folded', this.listsFolded);
    // If the tag is folded away, the parent that hides it is marked.
    let shown = this.current;
    const rows = new Map(this.allRows().map((row) => [row.dataset.tag, row]));
    while (shown?.includes('/') && rows.get(shown)?.hasClass('is-folded')) shown = shown.slice(0, shown.lastIndexOf('/'));
    for (const [tag, row] of rows) row.toggleClass('is-active', tag === shown);
  }
}
