import { Component, Notice, debounce, parseYaml } from 'obsidian';
import { BASES } from '../events.js';
import { noteTags } from '../tags/note-tags.js';
import { readBase } from './base-filter.js';

// Feature: bases are listed under Bases in the sidebar (see tag-list.js) instead of between the notes: they are a way
// to look at notes. One can also take its notes out of the note list, so that a table of many books does not bury what
// was written.
export class Bases extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
    this.tests = new Map(); // TFile of a base -> { mtime, test }: test tells whether a note is in it, or is null
    this.hiding = new Set(); // paths of bases that keep their notes out of the list
    this.isOn = false;
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    const { vault, workspace } = this.app;
    this.isOn = true;
    this.hiding = new Set(this.plugin.hiddenBases);
    const queueUpdate = debounce(() => this.update(), 100);
    for (const name of ['create', 'modify']) this.registerEvent(vault.on(name, (file) => { if (file.extension === 'base') queueUpdate(); }));
    this.registerEvent(vault.on('rename', (file, before) => {
      if (this.hiding.has(before)) {
        this.hiding.delete(before);
        this.hiding.add(file.path);
        this.save();
      }
      if (file.extension === 'base') queueUpdate();
    }));
    this.registerEvent(vault.on('delete', (file) => {
      this.tests.delete(file);
      if (this.hiding.delete(file.path)) this.save();
      if (file.extension === 'base') queueUpdate();
    }));
    this.registerEvent(workspace.on('file-menu', (menu, file) => this.addToMenu(menu, file)));
    workspace.onLayoutReady(() => this.update());
    this.register(() => {
      queueUpdate.cancel();
      this.isOn = false;
      this.tests.clear();
      workspace.trigger(BASES);
    });
  }

  // None while Obsidian's Bases is turned off, because nothing could open them.
  files() {
    if (!this.isOn || !this.app.viewRegistry.isExtensionRegistered('base')) return [];
    return this.app.vault.getFiles().filter(({ extension }) => extension === 'base');
  }

  async update() {
    await Promise.all(this.files().map(async (file) => {
      const { mtime } = file.stat;
      if (this.tests.get(file)?.mtime === mtime) return;
      let test = null;
      try {
        test = readBase(parseYaml(await this.app.vault.cachedRead(file)));
      } catch { /* a damaged base hides nothing */ }
      this.tests.set(file, { mtime, test });
    }));
    if (!this.isOn) return;
    this.plugin.tagList.update();
    this.app.workspace.trigger(BASES);
  }

  // Whether the note list leaves this note out.
  hides(file) {
    if (!this.isOn || !this.hiding.size || file.extension !== 'md') return false;
    let note = null;
    for (const [base, { test }] of this.tests) {
      if (!test || !this.hiding.has(base.path)) continue;
      note ??= this.describe(file);
      if (test(note) === true) return true;
    }
    return false;
  }

  describe(file) {
    const { frontmatter } = this.app.metadataCache.getFileCache(file) ?? {};
    const folder = file.parent?.path ?? '';
    return {
      path: file.path, name: file.name, basename: file.basename, ext: file.extension, folder: folder === '/' ? '' : folder,
      tags: new Set(noteTags(this.app, file).keys()), properties: frontmatter ?? {},
    };
  }

  // Offered only if it is certain which notes the base is about.
  addToMenu(menu, file) {
    const isHiding = this.isHiding(file);
    if (file.extension !== 'base' || !(isHiding || this.tests.get(file)?.test)) return;
    menu.addItem((item) => item.setSection('action')
      .setTitle(isHiding ? 'Show its notes in the list' : 'Hide its notes from the list')
      .setIcon(isHiding ? 'eye' : 'eye-off')
      .onClick(() => this.setHiding(file, !isHiding)));
  }

  isHiding(file) {
    return this.hiding.has(file.path);
  }

  async setHiding(file, on) {
    if (on) this.hiding.add(file.path);
    else this.hiding.delete(file.path);
    await Promise.all([this.save(), this.update()]);
    if (!on) return;
    const notice = new Notice(createFragment((text) => {
      text.appendText(`Its notes are now only in ${file.basename}, their tags and search. `);
      text.createEl('a', { text: 'Undo', attr: { role: 'button', tabindex: '0' } }).addEventListener('click', () => {
        notice.hide();
        this.setHiding(file, false);
      });
    }), 8000);
  }

  save() {
    this.plugin.hiddenBases = [...this.hiding];
    return this.plugin.updateData({ hiddenBases: this.plugin.hiddenBases });
  }
}
