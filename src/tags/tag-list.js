import { Component, debounce, setIcon } from 'obsidian';
import { LIST_HEADING, TAG_FILTER } from '../events.js';
import { NOTES_VIEW } from '../note-list/notes-view.js';
import { templateCheck } from '../notes.js';
import { noteTags } from './note-tags.js';
import { RenameTagModal } from './tag-rename.js';

export const OPEN_TAGS = 'prose:open-tags'; // remembered per device

// Feature: all tags in the navbar, under the panel buttons. Clicking one shows only its notes in
// the Notes panel; clicking Notes shows every note again.
export class TagList extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
    this.workspace = plugin.app.workspace;
    this.tags = new Map(); // lowercase tag -> name
    this.current = null; // lowercase tag
    this.added = new Set(); // notes created while filtering stay listed, though not tagged yet
    this.open = new Set(this.app.loadLocalStorage(OPEN_TAGS) ?? []); // lowercase tags whose nested tags show
  }

  // The name of the tag whose notes the user is looking at.
  shown() {
    if (!this.current) return null;
    const isVisible = this.workspace.getLeavesOfType(NOTES_VIEW).some(({ view }) => view.containerEl.isShown());
    return (isVisible && this.tags.get(this.current)) || null;
  }

  includes(file) {
    return !this.current || this.added.has(file) || noteTags(this.app, file).has(this.current);
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    const { vault, metadataCache } = this.app;
    this.el = createDiv('litegral-tags');
    const queueUpdate = debounce(() => this.update(), 150);
    for (const name of ['changed', 'deleted', 'resolved']) {
      this.registerEvent(metadataCache.on(name, queueUpdate));
    }
    this.registerEvent(vault.on('create', (file) => { if (this.current) this.added.add(file); }));
    this.registerDomEvent(document, 'click', (evt) => {
      const leaves = this.workspace.getLeavesOfType(NOTES_VIEW);
      if (this.current && leaves.some((leaf) => leaf.tabHeaderEl?.contains(evt.target))) this.select(null);
    }, { capture: true });
    // The top panel group can be replaced when panels are moved around.
    const place = () => {
      const nav = this.workspace.leftSplit?.containerEl
        ?.querySelector('.workspace-tabs.mod-top > .workspace-tab-header-container');
      if (nav && this.el.parentElement !== nav) nav.append(this.el);
    };
    this.registerEvent(this.workspace.on('layout-change', place));
    this.workspace.onLayoutReady(() => {
      place();
      this.update();
    });
    this.register(() => {
      queueUpdate.cancel();
      this.el.remove();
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
    const isTemplate = templateCheck(this.app);
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (isTemplate(file)) continue;
      for (const [key, name] of noteTags(this.app, file)) if (!tags.has(key)) tags.set(key, name);
    }
    // Comparing part by part keeps nested tags right under their parent.
    const sorted = [...tags].map(([key, name]) => [key, name, key.split('/')]).sort(([, , a], [, , b]) => {
      const i = a.findIndex((part, n) => part !== b[n]);
      return i < 0 ? a.length - b.length : i >= b.length ? 1 : a[i].localeCompare(b[i], undefined, { numeric: true });
    });
    const same = sorted.map(([, name]) => name).join() === [...this.tags.values()].join();
    this.tags = new Map(sorted);
    // While Obsidian is still reading the vault, it does not know the tags yet.
    const { initialized = true, inProgressTaskCount = 0 } = this.app.metadataCache;
    const isEmpty = !tags.size && initialized && !inProgressTaskCount;
    if (!same || isEmpty !== this.isEmpty) {
      this.isEmpty = isEmpty;
      this.render();
      this.plugin.tagIcons.redrawNotes();
    }
    if (this.current && !tags.has(this.current)) this.select(null); // its last use was removed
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
    const rows = this.rows().filter((row) => !row.hasClass('is-folded'));
    const i = rows.indexOf(evt.currentTarget);
    const isOpen = this.open.has(key);
    const actions = {
      Enter: () => this.click(key, isParent),
      ' ': () => this.click(key, isParent),
      ArrowDown: () => rows[i + 1]?.focus(),
      ArrowUp: () => rows[i - 1]?.focus(),
      ArrowRight: () => (isParent && !isOpen ? this.setOpen(key, true) : isParent && rows[i + 1]?.focus()),
      ArrowLeft: () => (isParent && isOpen ? this.setOpen(key, false)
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
    this.markCurrent();
    this.workspace.trigger(TAG_FILTER);
  }

  markCurrent() {
    if (!this.el) return;
    this.el.toggleClass('is-filtering', this.current !== null);
    // If the tag is folded away, the parent that hides it is marked.
    let shown = this.current;
    const rows = new Map(this.rows().map((row) => [row.dataset.tag, row]));
    while (shown?.includes('/') && rows.get(shown)?.hasClass('is-folded')) shown = shown.slice(0, shown.lastIndexOf('/'));
    for (const [tag, row] of rows) row.toggleClass('is-active', tag === shown);
  }
}
