import { Component, ItemView, Keymap, Menu, Platform, debounce, moment, setIcon } from 'obsidian';
import { BASES, BLANK_NOTES, DRAFT_NAME, NOTE_ORDER, PINS, PRIVATE_KEYS, TAG_FILTER } from '../events.js';
import { ListHeading } from '../mobile/list-heading.js';
import { NAME_LENGTH, findTitle, isNamedAfter, overridesName, templateCheck, toFilename } from '../notes.js';
import { isLockedText } from '../private-notes/encryption.js';
import { noteTags } from '../tags/note-tags.js';
import { BASE_LIST } from '../tags/tag-list.js';
import { NOTE_ORDERS } from './note-orders.js';
import { CARD_TAG, OTHER_FILES, addCensoredText, createdTime, noteImages, toPreview } from './preview.js';
import { NoteSelection } from './selection.js';

const PANEL_ADDED_KEY = 'prose-by-litegral-notes-panel'; // on this device
export const NOTES_VIEW = 'litegral-notes';
const NOTES_BATCH = 50;

const NAME_ORDER = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// Sidebar panel: every note as a card with title, body preview, images and creation date.
class NotesView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.navigation = false;
    this.cards = new Map(); // TFile -> card
    this.files = []; // everything in the list, also what has no card yet
    this.limit = NOTES_BATCH;
    this.draft = null; // { file, name } while an H1 is being typed
    this.frame = null;
    this.typed = new Map(); // TFile -> editor, until the next frame
    this.typedFrame = null;
    this.titles = new Map(); // TFile -> { mtime, title }, for sorting
  }

  getViewType() { return NOTES_VIEW; }
  getDisplayText() { return 'Notes'; }
  getIcon() { return 'notebook-text'; }

  async onOpen() {
    this.contentEl.empty();
    this.contentEl.addClass('litegral-notes');
    // Shown where the heading above the list is not: on mobile, in the right sidebar and with "Three panes" off.
    // On mobile the list has its own heading.
    if (Platform.isMobile) this.heading = this.addChild(new ListHeading(this.plugin, this));
    this.sortEl = this.contentEl.createEl('button', { cls: 'clickable-icon litegral-notes-sort', attr: { 'aria-haspopup': 'menu' } });
    this.sortLabelEl = this.sortEl.createSpan();
    setIcon(this.sortEl.createSpan('litegral-notes-sort-arrow'), 'chevron-down');
    this.sortEl.addEventListener('click', () => this.plugin.showOrderMenu(this.sortEl));
    this.listEl = this.contentEl.createDiv('litegral-notes-list');
    this.emptyEl = this.contentEl.createDiv({ cls: 'litegral-notes-empty', text: 'No notes yet' });

    this.selection = this.addChild(new NoteSelection(this));

    const { vault, metadataCache, workspace } = this.app;
    // Changes to the list itself show on the next frame; edits inside notes can wait a moment.
    for (const name of ['create', 'delete', 'rename']) {
      this.registerEvent(vault.on(name, () => this.refreshSoon()));
    }
    this.registerEvent(workspace.on(BLANK_NOTES, () => this.refreshSoon()));
    this.queueRefresh = debounce(() => this.refresh(), 150);
    this.registerEvent(vault.on('modify', () => this.queueRefresh()));
    this.registerEvent(workspace.on('editor-change', (editor, { file }) => this.showTyping(file, editor)));
    this.registerEvent(workspace.on(DRAFT_NAME, (file, name) => this.setDraft(file, name)));
    // "resolved" covers startup, when links can be looked up only after the cards first appear.
    for (const name of ['changed', 'resolved']) {
      this.registerEvent(metadataCache.on(name, () => this.queueRefresh()));
    }
    this.registerEvent(workspace.on(PRIVATE_KEYS, () => {
      for (const [file, card] of this.cards) if (this.plugin.privateNotes.files.has(file)) this.loadBody(card, file);
    }));
    for (const name of [BASES, PINS]) this.registerEvent(workspace.on(name, () => this.refreshSoon()));
    for (const name of [TAG_FILTER, NOTE_ORDER]) {
      this.registerEvent(workspace.on(name, () => {
        this.limit = NOTES_BATCH;
        this.selection.clear();
        this.contentEl.scrollTop = 0;
        this.refresh();
      }));
    }
    this.registerEvent(workspace.on('file-open', () => {
      this.markActive();
      if (this.plugin.tagList.current || this.plugin.bases.hiding.size) this.refreshSoon(); // a finished note leaves To-do now
    }));

    // More cards are added as the list nears its end, so large vaults stay fast.
    this.registerDomEvent(this.contentEl, 'scroll', () => this.fill());
    // A new sidebar width can wrap titles differently; this also fires when the panel is shown.
    const observer = new ResizeObserver(() => {
      this.fitCards();
      this.fill();
    });
    observer.observe(this.contentEl);
    this.register(() => observer.disconnect());

    this.refresh();
  }

  async onClose() {
    this.queueRefresh.cancel();
    window.cancelAnimationFrame(this.frame);
    window.cancelAnimationFrame(this.typedFrame);
    this.typed.clear();
    this.cards.clear();
  }

  // One refresh per frame, however many files changed at once.
  refreshSoon() {
    this.frame ??= window.requestAnimationFrame(() => {
      this.frame = null;
      this.refresh();
    });
  }

  // The card follows the text as it is typed, before the note is saved. Once per frame is enough.
  showTyping(file, editor) {
    if (!this.cards.has(file)) return;
    this.typed.set(file, editor);
    this.typedFrame ??= window.requestAnimationFrame(() => {
      this.typedFrame = null;
      for (const [changed, source] of this.typed) this.drawTyped(changed, source.getValue());
      this.typed.clear();
    });
  }

  setDraft(file, name) {
    const previous = this.draft?.file;
    this.draft = name ? { file, name } : null;
    for (const changed of new Set([previous, file])) {
      const card = this.cards.get(changed);
      if (!card) continue;
      card.titleEl.setText(this.titleOf(changed));
      this.fitCards([card]);
    }
  }

  // The first line of the note, if that is its title.
  titleOf(file) {
    if (this.draft?.file === file) return this.draft.name;
    const card = this.cards.get(file);
    return (card?.name === file.basename && card.title) || file.basename;
  }

  // The first line, if that is the title: see overridesName. Null if the file name is.
  firstLine(file, lines) {
    const found = this.plugin.isOn('titles') ? findTitle(lines.length, (n) => lines[n - 1]) : null;
    if (!found) return { found, title: null };
    if (isNamedAfter(file.basename, found.title)) {
      // With a number at the end, a short name says more than the title does.
      const isWhole = file.basename === toFilename(found.title) || found.title.length > NAME_LENGTH;
      return { found, title: isWhole ? found.title : null, isNamed: true };
    }
    return { found, title: overridesName(this.plugin, file, found, lines[0].trimEnd() === '---') ? found.title : null };
  }

  // What counts as a title has changed: the next refresh reads the notes again.
  forgetTitles() {
    this.titles.clear();
    for (const card of this.cards.values()) card.mtime = null;
  }

  // Sorting by title needs the first line of every note, also of those without a card. Reads what changed since.
  async readTitles(files) {
    if (this.isReading) return;
    const old = files.filter((file) => file.extension === 'md' && this.titles.get(file)?.mtime !== file.stat.mtime);
    if (!old.length) return;
    this.isReading = true;
    try {
      for (let i = 0; i < old.length; i += 200) {
        await Promise.all(old.slice(i, i + 200).map(async (file) => {
          const { mtime } = file.stat;
          const text = await this.app.vault.cachedRead(file).catch(() => '');
          const title = isLockedText(text) ? null : this.firstLine(file, text.split(/\r?\n/, 1000)).title;
          this.titles.set(file, { mtime, title });
        }));
      }
    } finally {
      this.isReading = false;
    }
    this.refreshSoon();
  }

  // Splits a note into what its card shows as title and as body.
  fillCard(card, file, text) {
    const lines = text.split(/\r?\n/, 1000);
    const { found, title, isNamed } = this.firstLine(file, lines);
    const isDraft = this.draft?.file === file;
    card.title = title;
    if (found && !found.h1 && (isDraft || isNamed || title)) lines.splice(found.line - 1, 1);
    else lines.length = 0;
    this.drawBody(card, file, toPreview(lines.length ? lines.join('\n') : text));
    this.showTitle(card, file);
  }

  showTitle(card, file) {
    const title = this.titleOf(file);
    if (card.titleEl.textContent === title) return;
    card.titleEl.setText(title);
    this.fitCards([card]);
  }

  refresh() {
    const { noteOrder, blankNotes, tagList, bases, pins } = this.plugin;
    const active = this.app.workspace.getActiveFile();
    const byName = (a, b) => NAME_ORDER.compare(a.name, b.name);
    const useTitles = noteOrder === 'title' && this.plugin.isOn('titles');
    const isTemplate = templateCheck(this.app);
    const others = tagList.current === BASE_LIST ? ['base'] : this.plugin.isOn('otherFiles')
      ? Object.keys(OTHER_FILES).filter((type) => !(type === 'base' && bases.isOn) && this.app.viewRegistry.isExtensionRegistered(type)) : [];
    const files = this.app.vault.getFiles()
      .filter(({ extension }) => extension === 'md' || others.includes(extension))
      .filter((file) => !blankNotes.isHidden(file) && tagList.includes(file) && !isTemplate(file))
      // A note that starts to belong to such a base while it is written stays until the user moves on.
      .filter((file) => tagList.current || !bases.hides(file) || (file === active && this.cards.has(file)))
      .map((file) => ({
        file,
        time: noteOrder === 'edited' ? file.stat.mtime : createdTime(this.app, file), // also the date on the card
        isNew: blankNotes.notes.has(file), // on top until it has a name
        isPinned: pins.has(file),
        name: (useTitles && (this.titles.get(file)?.title || this.cards.get(file)?.title)) || file.basename,
      }))
      .sort((a, b) => b.isNew - a.isNew
        || b.isPinned - a.isPinned
        || (noteOrder === 'title' ? byName(a, b) : b.time - a.time)
        || b.file.stat.mtime - a.file.stat.mtime // Windows can give quick successive notes the same creation time
        || a.file.path.localeCompare(b.file.path));
    this.files = files.map(({ file }) => file);
    this.selection.prune(new Set(this.files));
    if (useTitles) this.readTitles(this.files);
    this.total = files.length;
    this.emptyEl.toggle(files.length === 0);
    this.emptyEl.setText(tagList.emptyText());
    const [order] = NOTE_ORDERS[noteOrder];
    if (this.sortLabelEl.textContent !== order) this.sortLabelEl.setText(order);

    const shown = files.slice(0, this.limit);
    const keep = new Set(shown.map(({ file }) => file));
    for (const [file, card] of this.cards) {
      if (keep.has(file)) continue;
      card.el.remove();
      this.cards.delete(file);
    }
    shown.forEach(({ file, time }, i) => {
      const card = this.cards.get(file) ?? this.createCard(file);
      this.updateCard(card, file, time);
      const current = this.listEl.children[i];
      if (current !== card.el) this.listEl.insertBefore(card.el, current ?? null);
    });
    this.selection.draw();
    this.markActive();
    this.fitCards();
  }

  // Also for a note further down, which has no card yet.
  focusCard(file) {
    const index = this.files.indexOf(file);
    if (index >= this.limit) {
      this.limit = index + NOTES_BATCH;
      this.refresh();
    }
    const el = this.cards.get(file)?.el;
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest' });
  }

  fill() {
    const { scrollTop, clientHeight, scrollHeight } = this.contentEl;
    if (!clientHeight || this.limit >= this.total) return;
    if (scrollTop + clientHeight < scrollHeight - 600) return;
    this.limit += NOTES_BATCH;
    this.refresh();
  }

  createCard(file) {
    const el = createDiv({ cls: 'litegral-note-card', attr: { role: 'button', tabindex: '0' } });
    const card = {
      el,
      titleEl: el.createDiv('litegral-note-title'),
      bodyEl: el.createDiv('litegral-note-body'),
      imagesEl: el.createDiv('litegral-note-images'),
      dateEl: null,
      images: '',
      text: '', // the preview, and what it was last drawn from
      drawn: null,
      name: null, // the file name it was loaded with
      title: null, // the whole first line, if the file is named after it
      mtime: null,
    };
    const footerEl = el.createDiv('litegral-note-date');
    card.dateEl = footerEl.createSpan(); // first on every card, so the dates line up
    const other = OTHER_FILES[file.extension];
    if (other) {
      footerEl.createSpan({ text: ' · ' });
      setIcon(footerEl.createSpan('litegral-note-type'), other.icon);
      footerEl.createSpan({ text: other.label });
    }
    card.pinEl = footerEl.createSpan({ cls: 'litegral-note-pin', attr: { 'aria-label': 'Pinned' } });
    setIcon(card.pinEl, 'pin');
    if (file.extension === 'base') {
      card.hidesEl = footerEl.createSpan({ cls: 'litegral-note-type litegral-base-hides', attr: { 'aria-label': 'Its notes are not in the note list' } });
      setIcon(card.hidesEl, 'eye-off');
    }
    const open = (evt) => {
      if (evt.type === 'click' && this.selection.onClick(evt, file)) return;
      this.markActive(file); // at once, so the highlight does not dip while the note loads
      // On a phone the list is in front of the note, and moves away once that is there.
      if (Platform.isPhone && this.plugin.phone.isHome()) this.plugin.phone.open(file);
      else this.app.workspace.getLeaf(Keymap.isModEvent(evt)).openFile(file, { active: true });
    };
    // A long press showed the menu: lifting the finger is not a tap, which would open the note and close the menu.
    let isHeld = false;
    el.addEventListener('touchstart', () => { isHeld = false; }, { passive: true });
    el.addEventListener('touchend', (evt) => { if (isHeld) evt.preventDefault(); });
    el.addEventListener('click', open);
    el.addEventListener('auxclick', (evt) => { if (evt.button === 1) open(evt); });
    el.addEventListener('mousedown', (evt) => { if (evt.button === 1) evt.preventDefault(); });
    el.addEventListener('keydown', (evt) => {
      if (evt.key !== 'Enter' && evt.key !== ' ') return;
      evt.preventDefault();
      open(evt);
    });
    el.addEventListener('contextmenu', (evt) => {
      evt.preventDefault();
      isHeld = Platform.isMobile;
      if (this.selection.showMenu(evt, file)) return;
      const menu = new Menu();
      this.app.workspace.trigger('file-menu', menu, file, 'file-explorer-context-menu', null);
      // A note is renamed by its title. These have none, and Obsidian adds this only in its own file list.
      if (other && typeof this.app.fileManager.promptForFileRename === 'function') {
        menu.addItem((item) => item.setSection('action').setTitle('Rename').setIcon('pencil').onClick(() => this.app.fileManager.promptForFileRename(file)));
      }
      menu.showAtMouseEvent(evt);
    });
    this.cards.set(file, card);
    return card;
  }

  updateCard(card, file, time) {
    const date = moment(time).format('D MMM YYYY');
    const title = this.titleOf(file);
    if (card.titleEl.textContent !== title) card.titleEl.setText(title); // refresh() measures them all at once
    if (card.dateEl.textContent !== date) card.dateEl.setText(date);
    card.pinEl.toggle(this.plugin.pins.has(file));
    card.hidesEl?.toggle(this.plugin.bases.isHiding(file));
    this.updateImages(card, file);
    if (card.mtime === file.stat.mtime && card.name === file.basename) {
      if (card.text.includes('#')) this.drawBody(card, file); // its tags may be known only now
      return;
    }
    card.mtime = file.stat.mtime;
    card.name = file.basename;
    this.loadBody(card, file);
  }

  updateImages(card, file) {
    // The path includes the image's modified time, so an edited image reloads.
    const shown = this.plugin.isOn('cardImages') ? noteImages(this.app, file) : [];
    const paths = shown.map((image) => this.app.vault.getResourcePath(image));
    const images = paths.join('\n');
    if (card.images === images) return;
    card.images = images;
    card.imagesEl.empty();
    for (const src of paths) {
      const img = card.imagesEl.createEl('img', {
        attr: { alt: '', loading: 'lazy', decoding: 'async', draggable: 'false', src },
      });
      // A damaged image leaves no gap.
      img.addEventListener('error', () => {
        img.remove();
        card.el.toggleClass('has-images', card.imagesEl.childElementCount > 0);
      });
    }
    card.el.toggleClass('has-images', paths.length > 0);
  }

  async loadBody(card, file) {
    const { mtime } = card;
    try {
      const raw = await this.app.vault.cachedRead(file);
      // Skip if the note changed again meanwhile; the newer read will fill it in.
      if (card.mtime !== mtime) return;
      const unsaved = this.unsavedText(file); // typing went on while the file was saved and read
      if (unsaved !== null) return this.drawTyped(file, unsaved);
      const other = OTHER_FILES[file.extension];
      if (other) return this.drawBody(card, file, other.text(raw));
      if (!isLockedText(raw)) return this.fillCard(card, file, raw);
      const text = await this.plugin.privateNotes.peek(raw).catch(() => null);
      if (card.mtime !== mtime) return;
      if (text === null || !this.plugin.privateNotes.keys.size) {
        card.text = '';
        card.drawn = null;
        card.title = null;
        this.showTitle(card, file);
        addCensoredText(card.bodyEl, file.stat.ctime);
      } else {
        this.fillCard(card, file, text);
      }
    } catch {
      if (card.mtime === mtime) card.mtime = null; // try again on the next refresh
    }
  }

  drawTyped(file, text) {
    const card = this.cards.get(file);
    const { files, keys } = this.plugin.privateNotes;
    if (card && (!files.has(file) || keys.size)) this.fillCard(card, file, text);
  }

  // What an editor has that the file does not have yet, or null.
  unsavedText(file) {
    const leaf = this.app.workspace.getLeavesOfType('markdown').find(({ view }) => view.file === file && view.dirty && view.editor);
    return leaf ? leaf.view.editor.getValue() : null;
  }

  // The preview, with each tag as a small label with its icon. Drawn again only if something changed.
  drawBody(card, file, text = card.text) {
    card.text = text;
    const { tagIcons, privateNotes } = this.plugin;
    const known = text.includes('#') ? noteTags(this.app, file) : new Map();
    const isPrivate = privateNotes.files.has(file); // Obsidian does not know the tags of these
    const parts = [];
    let end = 0;
    for (const match of text.matchAll(CARD_TAG)) {
      const [all, before, tag] = match;
      if (!(known.has(tag.toLowerCase()) || (isPrivate && /\D/.test(tag)))) continue;
      parts.push(text.slice(end, match.index + before.length), { tag, icon: tagIcons.find(tag) });
      end = match.index + all.length;
    }
    parts.push(text.slice(end));
    const drawn = JSON.stringify(parts);
    if (drawn === card.drawn) return;
    card.drawn = drawn;
    card.bodyEl.empty();
    for (const part of parts) {
      if (typeof part === 'string') {
        card.bodyEl.appendText(part);
        continue;
      }
      const url = part.icon && tagIcons.url(part.icon);
      const el = card.bodyEl.createSpan({ cls: 'litegral-note-tag', text: `${url ? '' : '#'}${part.tag.split('/').filter(Boolean).pop()}` });
      el.toggleClass('is-long', el.textContent.length > 20); // may not fit on the card: ends in dots then
      if (!url) continue;
      const iconEl = createSpan('litegral-note-tag-icon');
      iconEl.style.setProperty('--litegral-tag-icon', url);
      el.prepend(iconEl);
    }
  }

  drawTags() {
    for (const [file, card] of this.cards) if (card.text.includes('#')) this.drawBody(card, file);
  }

  // Title and body share three lines: a two-line title leaves one for the body.
  fitCards(cards = [...this.cards.values()]) {
    if (!cards.length || !this.contentEl.clientHeight) return;
    const lineHeight = parseFloat(getComputedStyle(cards[0].titleEl).lineHeight);
    const long = cards.map((card) => card.titleEl.clientHeight > lineHeight * 1.5);
    cards.forEach((card, i) => card.el.toggleClass('has-long-title', long[i]));
  }

  markActive(active = this.app.workspace.getActiveFile()) {
    for (const [file, card] of this.cards) card.el.toggleClass('is-active', file === active);
  }
}

// Feature: the Notes panel, added to the left sidebar once and then left where the user puts it.
export class NotesPanel extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
  }

  onload() {
    const { plugin } = this;
    plugin.registerView(NOTES_VIEW, (leaf) => new NotesView(leaf, plugin));
    plugin.addCommand({ id: 'open-notes', name: 'Show notes', callback: () => this.show() });
    plugin.app.workspace.onLayoutReady(async () => {
      // Hidden sidebar panels load lazily; load ours now so its plus button is always there.
      for (const leaf of plugin.app.workspace.getLeavesOfType(NOTES_VIEW)) await leaf.loadIfDeferred?.();
      // Phones and tablets have panels of their own, but can get the settings of a computer through sync. So these
      // remember it on the device.
      if (Platform.isMobile) {
        if (plugin.app.loadLocalStorage(PANEL_ADDED_KEY)) return;
        if (!plugin.app.workspace.getLeavesOfType(NOTES_VIEW).length) await this.show();
        plugin.app.saveLocalStorage(PANEL_ADDED_KEY, true);
        return;
      }
      const data = (await plugin.loadData()) ?? {};
      if (data.notesPanelAdded) return;
      await this.show();
      await plugin.updateData({ notesPanelAdded: true });
    });
  }

  show() {
    return this.plugin.app.workspace.ensureSideLeaf(NOTES_VIEW, 'left', { active: true, reveal: true });
  }
}
