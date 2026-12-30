import { Component, Keymap, MarkdownView, Menu, Notice, debounce, moment, setIcon } from 'obsidian';
import { PRIVATE_KEYS, TAG_FILTER } from '../events.js';
import { MediaUses, addedTime, isMedia, typeOf } from './media-files.js';
import { Thumbnails, copyImage } from './thumbnails.js';
import { pageLines } from '../templates/template-text.js';

const OPEN = 'litegral-media-open'; // body classes
const AT_END = 'litegral-media-at-end';
const COLUMN = 210; // the least width of a column
const GAP = 10;
const BATCH = 40;
const CARD_RATIO = 1.5; // of files without a picture
const PDF_RATIO = 0.96;
const toSearch = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const KINDS = { // key -> label, icon; the first is the default
  all: ['All media', 'images'],
  image: ['Images', 'image'],
  pdf: ['PDFs', 'file-text'],
  audio: ['Audio', 'audio-lines'],
  video: ['Video', 'film'],
  other: ['Other files', 'file'],
  template: ['Templates', 'layout-template'], // not media, so only shown when chosen
  unused: ['Not in any note', 'circle-dashed'],
};

// Feature: a button beside the vault name that opens every attachment as a gallery. It slides over the list and
// the note like a drawer: the note stays open below, and closing the drawer leaves everything as it was.
export class Media extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
    this.workspace = plugin.app.workspace;
    this.uses = new Map();
    this.kind = 'all';
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    this.reader = new MediaUses(this.plugin);
    this.thumbnails = new Thumbnails(this.app);
    this.addButton();
    const command = this.plugin.addCommand({ id: 'open-media', name: 'Show media', callback: () => this.toggle() });
    this.register(() => {
      this.close();
      this.thumbnails.clear();
      this.plugin.removeCommand?.(command.id.replace(`${this.plugin.manifest.id}:`, ''));
    });
    const { vault, metadataCache } = this.app;
    const queueRefresh = debounce(() => this.refresh(), 200);
    this.register(() => queueRefresh.cancel());
    for (const name of ['create', 'delete', 'rename', 'modify']) this.registerEvent(vault.on(name, () => { if (this.el) queueRefresh(); }));
    this.registerEvent(metadataCache.on('resolved', () => { if (this.el) queueRefresh(); }));
    this.registerEvent(this.workspace.on(PRIVATE_KEYS, () => this.refresh()));
    // Whatever takes the user to a note or a list puts the drawer away.
    for (const name of ['file-open', 'active-leaf-change', TAG_FILTER]) {
      this.registerEvent(this.workspace.on(name, () => { if (!this.isDragging) this.close(false); }));
    }
    this.registerDomEvent(document, 'click', (evt) => {
      if (this.el && evt.target.closest?.('.mod-left-split .workspace-tabs.mod-top > .workspace-tab-header-container')) this.close(false);
    }, { capture: true });
  }

  // ---- the button ----

  addButton() {
    const button = createDiv({ cls: 'clickable-icon litegral-media-button', attr: { role: 'button', tabindex: '0', 'aria-label': 'Media', 'data-tooltip-position': 'top' } });
    this.button = button;
    setIcon(button, 'images');
    button.addEventListener('mousedown', (evt) => evt.preventDefault());
    button.addEventListener('click', () => this.toggle());
    this.onEnter(button, () => this.toggle());
    this.acceptFiles(button);
    const place = () => {
      const row = this.workspace.leftSplit?.containerEl?.querySelector('.workspace-sidedock-vault-profile');
      if (row && button.parentElement !== row) row.append(button);
    };
    this.registerEvent(this.workspace.on('layout-change', place));
    this.workspace.onLayoutReady(place);
    this.register(() => button.remove());
  }

  onEnter(el, action) {
    el.addEventListener('keydown', (evt) => {
      if (evt.target !== el || (evt.key !== 'Enter' && evt.key !== ' ')) return;
      evt.preventDefault();
      evt.stopPropagation();
      action(evt);
    });
  }

  // Files dropped here from other apps are kept as attachments.
  acceptFiles(el) {
    const isOutside = (evt) => !this.isDragging && [...evt.dataTransfer?.types ?? []].includes('Files');
    let depth = 0;
    const mark = (on) => el.toggleClass('is-drop', on);
    el.addEventListener('dragenter', (evt) => { if (isOutside(evt)) { depth++; mark(true); } });
    el.addEventListener('dragleave', (evt) => { if (isOutside(evt) && --depth <= 0) { depth = 0; mark(false); } });
    el.addEventListener('dragover', (evt) => {
      if (!isOutside(evt)) return;
      evt.preventDefault();
      evt.stopPropagation();
      evt.dataTransfer.dropEffect = 'copy';
    });
    el.addEventListener('drop', (evt) => {
      depth = 0;
      mark(false);
      if (!isOutside(evt)) return;
      evt.preventDefault();
      evt.stopPropagation();
      this.add([...evt.dataTransfer.files]);
    });
  }

  async add(files) {
    let added = 0;
    for (const file of files) {
      if (!file.name.includes('.')) continue; // a folder
      try {
        const data = await file.arrayBuffer();
        await this.app.vault.createBinary(await this.app.fileManager.getAvailablePathForAttachment(file.name), data);
        added++;
      } catch (err) {
        console.error('Prose: could not add a file', err);
        new Notice(`Could not add "${file.name}": ${err.message}`);
      }
    }
    if (added && !this.el) new Notice(added === 1 ? 'Added to your media' : `Added ${added} files to your media`);
  }

  // ---- the drawer ----

  toggle() {
    if (this.el) this.close();
    else this.open();
  }

  open(kind = 'all') {
    const { containerEl } = this.workspace;
    if (this.el) this.close(false);
    if (!containerEl) return;
    this.note = this.workspace.getActiveViewOfType(MarkdownView) ?? null;
    this.hadFocus = !!this.note?.contentEl.contains(document.activeElement);
    this.query = '';
    this.kind = kind;
    this.showHeld = false;
    this.drawn = null;
    this.files = null;
    this.old = new Map();
    this.monthEls = new Map();
    const el = createDiv({ cls: 'litegral-media', attr: { role: 'dialog', 'aria-labelledby': 'litegral-media-heading' } }); // Obsidian would show an aria-label as a tooltip
    this.el = el;
    const header = el.createDiv('litegral-media-header');
    this.headingEl = header.createDiv({ cls: 'litegral-media-heading', attr: { id: 'litegral-media-heading', role: 'button', tabindex: '0', 'aria-haspopup': 'menu' } });
    this.headingEl.addEventListener('click', () => this.showKinds());
    this.onEnter(this.headingEl, () => this.showKinds());
    const search = header.createDiv('litegral-media-search');
    setIcon(search.createSpan(), 'search');
    this.searchEl = search.createEl('input', { type: 'text', attr: { spellcheck: 'false' } });
    const find = debounce(() => {
      this.query = this.searchEl?.value ?? '';
      this.draw(true);
    }, 90);
    this.searchEl.addEventListener('input', find);
    const close = header.createDiv({ cls: 'clickable-icon litegral-media-close', attr: { role: 'button', tabindex: '0', 'aria-label': 'Close' } });
    setIcon(close, 'x');
    close.addEventListener('click', () => this.close());
    this.onEnter(close, () => this.close());
    this.scrollEl = el.createDiv('litegral-media-scroll');
    this.scrollEl.addEventListener('scroll', () => this.fill());
    this.hintEl = this.scrollEl.createDiv('litegral-media-hint');
    this.gridEl = this.scrollEl.createDiv('litegral-media-grid');
    // PDFs are drawn once they come near the screen.
    this.seen = new Set();
    this.pdfs = new WeakMap();
    this.watcher = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) this.seen.delete(target);
        else {
          this.seen.add(target);
          this.drawPage(target, this.pdfs.get(target));
        }
      }
    }, { root: this.scrollEl, rootMargin: '300px' });
    this.emptyEl = this.scrollEl.createDiv('litegral-media-empty');
    el.addEventListener('keydown', (evt) => this.onKey(evt));
    this.acceptFiles(el);
    // Below the sidebar button, which Obsidian or Prose keeps last in the window's corner.
    const toggle = this.workspace.leftSidebarToggleButtonEl;
    containerEl.insertBefore(el, toggle?.parentElement === containerEl ? toggle : null);
    this.place();
    this.observer = new ResizeObserver(() => {
      this.place();
      this.layoutSoon();
    });
    for (const part of [containerEl, this.workspace.leftSplit?.containerEl, this.workspace.rootSplit?.containerEl]) if (part) this.observer.observe(part);
    document.body.addClass(OPEN);
    this.button.addClass('is-active');
    this.button.setAttr('aria-expanded', 'true');
    this.drawHeading();
    this.searchEl.focus();
    this.refresh();
  }

  close(giveFocusBack = true) {
    const { el, note } = this;
    if (!el) return;
    this.el = null;
    this.observer.disconnect();
    this.watcher.disconnect();
    this.seen.clear();
    window.cancelAnimationFrame(this.frame);
    this.frame = null;
    this.tiles = null;
    this.run = null;
    this.viewer = null;
    document.body.removeClasses([OPEN, AT_END]);
    this.button.removeClass('is-active');
    this.button.setAttr('aria-expanded', 'false');
    const hadFocus = el.contains(document.activeElement);
    el.addClass('is-closing');
    window.setTimeout(() => el.remove(), 120);
    if (giveFocusBack && hadFocus && this.hadFocus && note?.containerEl.isConnected) note.leaf.setEphemeralState({ focus: true });
  }

  // Over the list and the note, and beside the panel buttons and the right sidebar.
  place() {
    if (!this.el) return;
    const { containerEl, leftSplit, rootSplit } = this.workspace;
    const all = containerEl.getBoundingClientRect();
    const root = rootSplit.containerEl.getBoundingClientRect();
    const left = leftSplit?.containerEl?.getBoundingClientRect();
    const hasPanes = this.plugin.isOn('panes') && left && !leftSplit.collapsed;
    const isRtl = document.body.hasClass('mod-rtl');
    const start = isRtl ? all.right - (hasPanes ? left.right : root.right) : (hasPanes ? left.left : root.left) - all.left;
    const end = isRtl ? root.left - all.left : all.right - root.right;
    this.el.style.insetInlineStart = `${Math.max(0, Math.round(start))}px`;
    this.el.style.insetInlineEnd = `${Math.max(0, Math.round(end))}px`;
    this.el.toggleClass('is-at-start', start < 60);
    this.el.toggleClass('is-at-end', end < 60);
    document.body.toggleClass(AT_END, end < 60);
  }

  onKey(evt) {
    if (evt.isComposing) return;
    const { key } = evt;
    if (key === 'Escape') {
      evt.preventDefault();
      evt.stopPropagation();
      if (this.viewer) this.closeViewer();
      else if (this.searchEl.value) {
        this.searchEl.value = '';
        this.query = '';
        this.draw(true);
      } else this.close();
      return;
    }
    const step = { ArrowRight: 1, ArrowLeft: -1 }[key] * (document.body.hasClass('mod-rtl') ? -1 : 1);
    if (this.viewer) {
      if (step && !/^(AUDIO|VIDEO)$/.test(evt.target.tagName)) this.stepViewer(step);
      return;
    }
    const tile = evt.target.closest?.('.litegral-media-tile');
    if (tile) {
      const at = this.tiles.findIndex(({ el }) => el === tile);
      const next = step ? this.tiles[at + step] : { ArrowDown: this.near(at, 1), ArrowUp: this.near(at, -1) }[key];
      if (next) {
        evt.preventDefault();
        next.el.focus();
      } else if (key === 'ArrowUp') this.searchEl.focus();
      else if (key.length === 1 && key !== ' ' && !evt.ctrlKey && !evt.metaKey && !evt.altKey) this.searchEl.focus(); // typing searches
    } else if (key === 'ArrowDown' && evt.target === this.searchEl) {
      evt.preventDefault();
      this.tiles?.[0]?.el.focus();
    }
  }

  // The closest tile above or below in the same column.
  near(at, way) {
    const { x, y } = this.tiles[at];
    return this.tiles.filter((tile) => tile.x === x && (tile.y - y) * way > 0).sort((a, b) => (a.y - b.y) * way)[0];
  }

  showKinds() {
    const counts = this.counts();
    const menu = new Menu();
    for (const [key, [label, icon]] of Object.entries(KINDS)) {
      if (key === 'unused') menu.addSeparator();
      else if (key === 'template' ? !this.plugin.isOn('templates') : key !== 'all' && !counts[key]) continue;
      menu.addItem((item) => item.setTitle(label).setIcon(icon).setChecked(this.kind === key).onClick(() => {
        this.kind = key;
        this.drawHeading();
        this.draw(true);
      }));
    }
    this.plugin.showMenuUnder(menu, this.headingEl);
  }

  counts() {
    const counts = {};
    for (const { type } of this.files ?? []) counts[type] = (counts[type] ?? 0) + 1;
    return counts;
  }

  drawHeading() {
    const [label, icon] = KINDS[this.kind];
    this.headingEl.empty();
    setIcon(this.headingEl.createSpan('litegral-media-heading-icon'), icon);
    this.headingEl.createSpan({ text: this.kind === 'all' ? 'Media' : label });
    setIcon(this.headingEl.createSpan('litegral-media-heading-arrow'), 'chevron-down');
    this.searchEl.placeholder = this.kind === 'template' ? 'Search templates' : 'Search by file or note';
  }

  // ---- the files ----

  async refresh() {
    if (!this.el) return;
    const { el } = this;
    const [{ uses, isComplete }, templates] = await Promise.all([this.reader.read(), this.readTemplates()]);
    if (this.el !== el) return;
    this.uses = uses;
    this.isComplete = isComplete;
    this.templates = templates;
    this.files = this.app.vault.getFiles().filter(isMedia).map((file) => {
      const notes = [...uses.get(file) ?? []];
      const names = notes.map((note) => note.basename);
      return { file, type: typeOf(file), time: addedTime(file), notes, text: toSearch([file.name, ...names].join('\n')) };
    }).sort((a, b) => b.time - a.time || a.file.path.localeCompare(b.file.path));
    this.draw();
  }

  async readTemplates() {
    const { templates } = this.plugin;
    if (!this.plugin.isOn('templates')) return [];
    return Promise.all(templates.list().map(async ({ file, name, folder }) => ({
      file, type: 'template', notes: [], folder, text: toSearch(`${name}\n${folder}`),
      lines: pageLines(await this.app.vault.cachedRead(file).catch(() => ''), name, templates.formats),
    })));
  }

  found() {
    const words = toSearch(this.query).split(/\s+/).filter(Boolean);
    if (this.kind === 'template') {
      const fits = this.templates.filter(({ text }) => words.every((word) => text.includes(word)));
      return { shown: words.length ? fits : [{ type: 'new', notes: [] }, ...fits], held: 0 };
    }
    // A file that no readable note uses may belong to a locked note, so it is held back until asked for.
    const isHeld = ({ notes }) => !this.isComplete && !this.showHeld && !notes.length;
    const fits = this.files.filter(({ type, notes, text }) => (this.kind === 'all' || (this.kind === 'unused' ? !notes.length : type === this.kind))
      && words.every((word) => text.includes(word)));
    return { shown: fits.filter((item) => !isHeld(item)), held: this.files.filter(isHeld).length };
  }

  draw(isNew = false) {
    if (!this.el || !this.files) return;
    const { shown, held } = this.found();
    const key = (item) => (item.type === 'new' ? 'new' : `${item.file.path}|${item.file.stat.mtime}|${item.notes.map((note) => note.path)}`);
    const drawn = shown.map(key).join('\n');
    this.drawHint(held);
    this.emptyEl.empty();
    this.emptyEl.toggle(!shown.length && !(held && !this.query));
    if (!shown.length) {
      setIcon(this.emptyEl.createDiv(), this.query ? 'search-x' : 'images');
      this.emptyEl.createDiv({ text: this.query ? 'Nothing found' : this.kind === 'unused' ? 'Every file is in a note' : 'Nothing here yet' });
      if (!this.files.length && this.kind !== 'template') this.emptyEl.createDiv({ cls: 'litegral-media-empty-tip', text: 'Drop pictures, PDFs or sounds here to keep them.' });
    }
    if (this.drawn === drawn && this.tiles && !isNew) return;
    this.drawn = drawn;
    this.shown = shown;
    // Tiles that stay keep their element, so the page does not blink.
    const old = new Map((this.tiles ?? []).map((tile) => [tile.key, tile]));
    this.tiles = [];
    this.next = 0;
    this.run = {}; // a newer drawing stops the older one
    this.keyOf = key;
    this.old = old;
    if (isNew) this.scrollEl.scrollTop = 0;
    this.want = isNew ? BATCH : Math.max(BATCH, old.size);
    this.addTiles(this.run);
  }

  drawHint(held) {
    this.hintEl.empty();
    this.hintEl.toggle(held > 0);
    if (!held) return;
    setIcon(this.hintEl.createDiv('litegral-media-hint-icon'), 'lock');
    const words = this.hintEl.createDiv('litegral-media-hint-text');
    words.createDiv({ cls: 'litegral-media-hint-title', text: held === 1 ? '1 file is hidden' : `${held} files are hidden` });
    words.createDiv({ text: `${held === 1 ? 'It isn’t' : 'They aren’t'} in any note you can read, so ${held === 1 ? 'it' : 'they'} may belong to a locked one.` });
    const show = this.hintEl.createEl('button', { text: held === 1 ? 'Show it' : 'Show them', attr: { type: 'button' } });
    const action = () => {
      this.showHeld = true;
      this.draw(true);
    };
    show.addEventListener('click', action);
    this.onEnter(show, action);
  }

  // Sizes are known before a tile is placed, so nothing jumps while images load.
  async addTiles(run) {
    if (this.adding === run) return;
    this.adding = run;
    while (this.run === run && this.next < Math.min(this.want, this.shown.length)) {
      const items = this.shown.slice(this.next, this.next + 12);
      const images = await Promise.all(items.map((item) => (item.type === 'image' ? this.thumbnails.get(item.file) : null)));
      if (this.run !== run || !this.el) return;
      items.forEach((item, i) => this.tiles.push(this.old.get(this.keyOf(item)) ?? this.createTile(item, images[i])));
      this.next += items.length;
      this.layout();
    }
    if (this.run !== run) return;
    this.adding = null;
    const keep = new Set(this.tiles);
    for (const tile of this.old.values()) if (!keep.has(tile)) {
      this.watcher.unobserve(tile.el);
      this.seen.delete(tile.el);
      tile.el.remove();
    }
    this.old = new Map();
    this.layout();
    this.fill();
  }

  fill() {
    if (!this.el || !this.run || this.adding || this.next >= this.shown.length) return;
    const { scrollTop, clientHeight, scrollHeight } = this.scrollEl;
    if (scrollTop + clientHeight < scrollHeight - 1200) return;
    this.want = this.next + BATCH;
    this.addTiles(this.run);
  }

  layoutSoon() {
    this.frame ??= window.requestAnimationFrame(() => {
      this.frame = null;
      this.layout();
      this.fill();
    });
  }

  // Each tile goes to the shortest column; each month starts on a new line.
  layout() {
    if (!this.el || !this.tiles) return;
    const width = this.gridEl.clientWidth;
    if (!width) return;
    const count = Math.max(2, Math.floor((width + GAP) / (COLUMN + GAP)));
    const size = (width - GAP * (count - 1)) / count;
    const heights = Array(count).fill(0);
    const isRtl = document.body.hasClass('mod-rtl');
    const months = new Map();
    let month = null;
    for (const tile of this.tiles) {
      if (tile.month !== month) {
        month = tile.month;
        const top = Math.max(...heights) + (months.size ? 26 : 0);
        months.set(month, top);
        heights.fill(top + 34);
      }
      const column = heights.indexOf(Math.min(...heights));
      const height = Math.round(size / tile.ratio);
      tile.x = column;
      tile.y = heights[column];
      const x = column * (size + GAP);
      Object.assign(tile.el.style, { width: `${size}px`, height: `${height}px`, transform: `translate(${isRtl ? width - x - size : x}px, ${tile.y}px)` });
      if (!tile.el.isConnected) this.gridEl.append(tile.el);
      heights[column] += height + GAP;
    }
    this.gridEl.style.height = `${Math.max(...heights)}px`;
    for (const [name, el] of this.monthEls) if (!months.has(name) || !el.isConnected) { el.remove(); this.monthEls.delete(name); }
    for (const [name, top] of months) {
      if (!this.monthEls.has(name)) this.monthEls.set(name, this.gridEl.createDiv({ cls: 'litegral-media-month', text: name }));
      this.monthEls.get(name).style.transform = `translateY(${top}px)`;
    }
  }

  createTile(item, image) {
    if (item.type === 'new' || item.type === 'template') return this.createTemplateTile(item);
    const { file, type, time, notes } = item;
    const date = moment(time);
    const el = createDiv({ cls: 'litegral-media-tile', attr: { role: 'button', tabindex: '0', draggable: 'true', 'data-type': type } }); // no aria-label: Obsidian would show it as a tooltip
    if (image) {
      el.createEl('img', { attr: { src: image.src, alt: '', draggable: 'false', decoding: 'async' } });
    } else {
      el.addClass('is-card');
      if (type === 'pdf') {
        el.addClass('is-pdf');
        this.pdfs.set(el, file);
        this.watcher.observe(el);
      }
      setIcon(el.createDiv('litegral-media-card-icon'), KINDS[type][1]);
      el.createDiv({ cls: 'litegral-media-card-name', text: file.basename });
      el.createDiv({ cls: 'litegral-media-card-type', text: file.extension });
    }
    const caption = el.createDiv('litegral-media-caption');
    if (image) caption.createDiv({ cls: 'litegral-media-name', text: file.name });
    caption.createDiv({ cls: 'litegral-media-used', text: notes.length ? `In ${notes[0].basename}${notes.length > 1 ? ` and ${notes.length - 1} more` : ''}` : 'Not in any note' });
    const copy = el.createDiv({ cls: 'litegral-media-copy', attr: { role: 'button', 'aria-label': type === 'image' ? 'Copy image' : 'Copy link' } });
    setIcon(copy, 'copy');
    copy.addEventListener('click', (evt) => {
      evt.stopPropagation();
      this.copy(item, copy);
    });
    el.addEventListener('click', (evt) => this.show(item, evt));
    el.addEventListener('auxclick', (evt) => { if (evt.button === 1) this.openTab(file, 'tab'); });
    this.onEnter(el, (evt) => this.show(item, evt));
    el.addEventListener('contextmenu', (evt) => {
      evt.preventDefault();
      this.showMenu(item, evt);
    });
    this.makeDraggable(el, file);
    return { key: this.keyOf(item), item, el, ratio: image ? Math.min(4, Math.max(0.4, image.ratio)) : type === 'pdf' ? PDF_RATIO : CARD_RATIO, month: date.format(date.isSame(moment(), 'year') ? 'MMMM' : 'MMMM YYYY') };
  }

  // A template is a sheet of paper, like a PDF. The first tile makes a new one.
  createTemplateTile(item) {
    const { file, folder, lines } = item;
    const { templates } = this.plugin;
    const el = createDiv({ cls: 'litegral-media-tile is-card', attr: { role: 'button', tabindex: '0', 'data-type': item.type } });
    const tile = { key: this.keyOf(item), item, el, ratio: PDF_RATIO, month: null };
    if (!file) {
      setIcon(el.createDiv('litegral-media-card-icon'), 'plus');
      el.createDiv({ cls: 'litegral-media-card-name', text: 'New template' });
      const make = () => {
        this.close(false);
        templates.make();
      };
      el.addEventListener('click', make);
      this.onEnter(el, make);
      return tile;
    }
    el.addClass('has-page');
    const sheet = el.createDiv('litegral-media-page').createDiv('litegral-media-sheet');
    for (const [kind, text] of lines) sheet.createDiv({ cls: kind.split(' ').map((one, i) => (i ? one : `is-${one}`)).join(' '), text });
    const name = el.createDiv({ cls: 'litegral-media-card-name', text: file.basename });
    if (folder) name.createSpan({ cls: 'litegral-media-folder', text: folder });
    const use = el.createDiv({ cls: 'litegral-media-copy', attr: { role: 'button', 'aria-label': 'New note from this' } });
    setIcon(use, 'square-pen');
    use.addEventListener('click', (evt) => {
      evt.stopPropagation();
      this.startFrom(file, evt);
    });
    const edit = (evt) => this.openTab(file, Keymap.isModEvent(evt));
    el.addEventListener('click', edit);
    el.addEventListener('auxclick', (evt) => { if (evt.button === 1) this.openTab(file, 'tab'); });
    this.onEnter(el, edit);
    el.addEventListener('contextmenu', (evt) => {
      evt.preventDefault();
      this.showMenu(item, evt);
    });
    return tile;
  }

  startFrom(file, evt) {
    this.close(false);
    this.plugin.templates.start(file, evt);
  }

  // The first page takes the place of the icon.
  async drawPage(el, file) {
    if (el.hasClass('has-page')) return;
    const { seen } = this;
    const page = await this.thumbnails.page(file, () => !!this.el && seen.has(el));
    if (!page || !el.isConnected || el.hasClass('has-page')) return;
    el.addClass('has-page');
    this.watcher.unobserve(el);
    el.querySelector('.litegral-media-card-icon').replaceWith(createDiv('litegral-media-page', (sheet) => {
      sheet.createEl('img', { attr: { src: page.src, alt: '', draggable: 'false', decoding: 'async' } });
    }));
    el.querySelector('.litegral-media-card-type').createSpan({ cls: 'litegral-media-pages', text: ` · ${page.count} ${page.count === 1 ? 'page' : 'pages'}` });
  }

  // The drawer moves out of the way while a file is dragged, so it can be dropped into the note below.
  makeDraggable(el, file) {
    el.addEventListener('dragstart', (evt) => {
      const manager = this.app.dragManager;
      if (typeof manager?.dragFile !== 'function' || typeof manager.onDragStart !== 'function') return evt.preventDefault();
      const picture = el.querySelector('img');
      this.isDragging = true;
      manager.onDragStart(evt, manager.dragFile(evt, file, this));
      if (picture) {
        const ghost = document.body.createEl('canvas', { cls: 'litegral-media-ghost' });
        const scale = 140 / Math.max(picture.naturalWidth, picture.naturalHeight, 1);
        ghost.width = Math.max(1, picture.naturalWidth * scale);
        ghost.height = Math.max(1, picture.naturalHeight * scale);
        ghost.getContext('2d').drawImage(picture, 0, 0, ghost.width, ghost.height);
        evt.dataTransfer.setDragImage(ghost, ghost.width / 2, ghost.height / 2);
        window.setTimeout(() => ghost.remove(), 0);
      }
      window.setTimeout(() => this.el?.addClass('is-away'), 0); // hiding it at once would end the drag
    });
    el.addEventListener('dragend', (evt) => {
      this.isDragging = false;
      if (evt.dataTransfer.dropEffect === 'none') this.el?.removeClass('is-away');
      else this.close(false);
    });
  }

  // ---- what can be done with a file ----

  link(file) {
    return `!${this.app.fileManager.generateMarkdownLink(file, this.note?.file?.path ?? '')}`;
  }

  async copy({ file, type }, button) {
    try {
      if (type === 'image') await copyImage(this.app, file);
      else await navigator.clipboard.writeText(this.link(file));
      if (!button) return void new Notice(type === 'image' ? 'Image copied' : 'Link copied');
      button.addClass('is-done');
      setIcon(button, 'check');
      window.setTimeout(() => {
        button.removeClass('is-done');
        setIcon(button, 'copy');
      }, 1200);
    } catch (err) {
      console.error('Prose: could not copy', err);
      new Notice(`Could not copy: ${err.message}`);
    }
  }

  // The note under the drawer, if it can be written in.
  editable() {
    const { note } = this;
    if (!note?.containerEl.isConnected || !note.file || note.getMode?.() !== 'source') return null;
    return note.contentEl.hasClass('litegral-is-locked') ? null : note;
  }

  insert(file) {
    const note = this.editable();
    if (!note) return;
    const { editor } = note;
    const { line } = editor.getCursor('to');
    const text = editor.getLine(line);
    // A picture inside a heading would become part of the note's title.
    if (/^#{1,6}\s/.test(text)) {
      const at = { line, ch: text.length };
      editor.replaceRange(`\n${this.link(file)}`, at, at, 'input');
      editor.setCursor({ line: line + 1, ch: editor.getLine(line + 1).length });
    } else {
      const from = editor.getCursor('from');
      const isAfterWord = /\S$/.test(editor.getLine(from.line).slice(0, from.ch));
      editor.replaceSelection(`${isAfterWord ? ' ' : ''}${this.link(file)}`, 'input');
    }
    this.hadFocus = true;
    this.close();
    editor.focus();
  }

  openTab(file, where = false) {
    this.close(false);
    this.workspace.getLeaf(where).openFile(file, { active: true });
  }

  showMenu(item, evt) {
    const { file, type, notes } = item;
    const menu = new Menu();
    const add = (section, title, icon, action) => menu.addItem((entry) => entry.setSection(section).setTitle(title).setIcon(icon).onClick(action));
    const isTemplate = type === 'template';
    const note = !isTemplate && this.editable();
    if (isTemplate) add('use', 'New note from this', 'square-pen', (click) => this.startFrom(file, click));
    if (note) add('use', `Add to "${note.file.basename}"`, 'corner-down-left', () => this.insert(file));
    if (type === 'image') add('use', 'Copy image', 'copy', () => this.copy(item));
    if (!isTemplate) add('use', 'Copy link', 'link', async () => {
      await navigator.clipboard.writeText(this.link(file));
      new Notice('Link copied');
    });
    add('open', 'Open in new tab', 'file-plus', () => this.openTab(file, 'tab'));
    if (typeof this.app.showInFolder === 'function') add('open', 'Show in folder', 'folder-open', () => this.app.showInFolder(file.path));
    for (const used of notes.slice(0, 5)) add('notes', `Go to "${used.basename}"`, 'file-text', () => this.openTab(used));
    if (typeof this.app.fileManager.promptForFileRename === 'function') add('change', 'Rename', 'pencil', () => this.app.fileManager.promptForFileRename(file));
    if (typeof this.app.fileManager.promptForDeletion === 'function') {
      menu.addItem((entry) => {
        entry.setSection('danger').setTitle('Delete').setIcon('trash-2').onClick(() => this.app.fileManager.promptForDeletion(file));
        entry.setWarning?.(true);
      });
    }
    if (evt.clientX || evt.clientY) menu.showAtMouseEvent(evt);
    else menu.showAtPosition(evt.target.getBoundingClientRect());
  }

  // ---- one file, large ----

  show(item, evt) {
    const where = evt && Keymap.isModEvent(evt);
    if (where) return this.openTab(item.file, where);
    if (item.type === 'pdf' || item.type === 'other') return this.openTab(item.file);
    this.viewer?.el.remove();
    const { file, type, notes } = item;
    const el = this.el.createDiv({ cls: 'litegral-media-viewer', attr: { tabindex: '-1' } });
    const stage = el.createDiv('litegral-media-stage');
    const src = this.app.vault.getResourcePath(file);
    if (type === 'image') stage.createEl('img', { attr: { src, alt: file.name } });
    else stage.createEl(type, { attr: { src, controls: '' } });
    stage.addEventListener('click', (click) => { if (click.target === stage) this.closeViewer(); });
    const bar = el.createDiv('litegral-media-bar');
    const button = (icon, label, action) => {
      const one = bar.createDiv({ cls: 'clickable-icon', attr: { role: 'button', tabindex: '0', 'aria-label': label, 'data-tooltip-position': 'top' } });
      setIcon(one, icon);
      one.addEventListener('click', (click) => action(click, one));
      this.onEnter(one, (press) => action(press, one));
    };
    button('arrow-left', 'Back to all', () => this.closeViewer());
    const about = bar.createDiv('litegral-media-about');
    about.createDiv({ cls: 'litegral-media-title', text: file.name });
    const used = about.createDiv('litegral-media-notes');
    if (!notes.length) used.setText('Not in any note');
    notes.slice(0, 4).forEach((note, i) => {
      used.appendText(i ? ', ' : 'In ');
      const link = used.createEl('a', { text: note.basename, attr: { role: 'button', tabindex: '0' } });
      link.addEventListener('click', () => this.openTab(note));
      this.onEnter(link, () => this.openTab(note));
    });
    if (notes.length > 4) used.appendText(` and ${notes.length - 4} more`);
    const note = this.editable();
    if (note) button('corner-down-left', `Add to "${note.file.basename}"`, () => this.insert(file));
    button('copy', type === 'image' ? 'Copy image' : 'Copy link', (click, one) => this.copy(item, one));
    button('more-horizontal', 'More', (click) => this.showMenu(item, click));
    this.viewer = { el, item };
    this.el.addClass('has-viewer');
    el.focus();
  }

  stepViewer(step) {
    const at = this.shown.findIndex(({ file }) => file === this.viewer.item.file);
    for (let i = at + step; at >= 0 && this.shown[i]; i += step) {
      if (this.shown[i].type !== 'pdf' && this.shown[i].type !== 'other') return this.show(this.shown[i]);
    }
  }

  closeViewer() {
    const { el, item } = this.viewer;
    el.remove();
    this.viewer = null;
    this.el.removeClass('has-viewer');
    const tile = this.tiles.find((one) => one.item.file === item.file);
    tile?.el.focus({ preventScroll: true });
    tile?.el.scrollIntoView({ block: 'nearest' });
  }
}
