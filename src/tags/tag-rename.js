import { MarkdownView, Modal, Notice, getAllTags, setIcon } from 'obsidian';
import { noteTags } from './note-tags.js';
import { OPEN_TAGS } from './tag-list.js';

const PROPERTY_TAGS = /^(tags?[ \t]*:)(.*(?:\n(?:[ \t#-].*|[ \t]*(?=\n)))*)/gim; // the "tags" property and its value

// Renames a tag, and the ones nested in it, in every note. Obsidian's own parser finds the tags in the text as it is
// on disk, and has to find the expected ones in the result before a note is saved. Otherwise the note stays as it is.
class TagRename {
  constructor(plugin, from, to) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.from = from;
    this.to = to;
    this.edits = []; // { file, before, after, tags, oldTags }
    this.failed = 0;
    this.saved = 0; // of this.total, for the message
    this.total = 0;
  }

  static async parse(app, text) {
    const bytes = new TextEncoder().encode(text);
    return (await app.metadataCache.computeMetadataAsync(bytes.buffer)) ?? {};
  }

  // The name as Obsidian would read it, or null if it cannot be a tag.
  static async clean(app, text) {
    const name = text.trim().replace(/^#+/, '').split('/').map((part) => part.trim().replace(/\s+/g, '-')).filter(Boolean).join('/');
    const { tags = [] } = name ? await TagRename.parse(app, `#${name}`) : {};
    return tags.length === 1 && tags[0].tag === `#${name}` ? name : null;
  }

  // Many notes at a time.
  static async each(items, action, onError) {
    const queue = [...items];
    const work = async () => {
      while (queue.length) {
        const item = queue.shift();
        try {
          await action(item);
        } catch (err) {
          onError(item, err);
        }
      }
    };
    await Promise.all(Array.from({ length: 100 }, work));
  }

  // Shows how far it is if it takes a while.
  async busy(action) {
    let notice;
    const show = () => {
      const text = `Renaming the tag… ${this.saved} of ${this.total}`;
      if (notice) notice.setMessage(text);
      else notice = new Notice(text, 0);
    };
    const timer = window.setInterval(show, 500);
    try {
      await action();
    } finally {
      window.clearInterval(timer);
      notice?.hide();
    }
  }

  static notesWith(app, tag) {
    return app.vault.getMarkdownFiles().filter((file) => noteTags(app, file).has(tag.toLowerCase()));
  }

  static keys(cache) {
    return new Set((getAllTags(cache) ?? []).map((tag) => tag.slice(1).toLowerCase()));
  }

  // The new name of a tag; tags that are not concerned keep theirs.
  rename(tag) {
    const isOurs = `${tag.toLowerCase()}/`.startsWith(`${this.from.toLowerCase()}/`);
    return isOurs ? this.to + tag.slice(this.from.length) : tag;
  }

  async change(text) {
    const cache = await TagRename.parse(this.app, text);
    let result = text;
    for (const { tag, position } of [...(cache.tags ?? [])].sort((a, b) => b.position.start.offset - a.position.start.offset)) {
      const { start, end } = position;
      if (result.slice(start.offset, end.offset) !== tag) throw new Error('a tag is not where it should be');
      result = `${result.slice(0, start.offset)}#${this.rename(tag.slice(1))}${result.slice(end.offset)}`;
    }
    const end = cache.frontmatterPosition?.end.offset;
    if (end) {
      const properties = result.slice(0, end).replace(PROPERTY_TAGS, (all, key, value) => (
        key + value.replace(/[^\s,"'[\]#]+/g, (tag) => this.rename(tag))));
      result = properties + result.slice(end);
    }
    const tags = new Set([...TagRename.keys(cache)].map((tag) => this.rename(tag).toLowerCase()));
    const found = TagRename.keys(await TagRename.parse(this.app, result));
    if (found.size !== tags.size || [...tags].some((tag) => !found.has(tag))) throw new Error('the result has other tags');
    return { after: result, tags, oldTags: TagRename.keys(cache) };
  }

  // All notes are read and checked before any is saved: Obsidian reads each saved note again, in the same queue.
  async editAll(files) {
    let todo = files;
    this.total = files.length;
    for (let attempt = 0; todo.length && attempt < 4; attempt++) {
      const ready = [];
      const changed = [];
      await TagRename.each(todo, async (file) => {
        const before = await this.app.vault.read(file);
        const { after, tags, oldTags } = await this.change(before);
        if (after !== before) ready.push({ file, before, after, tags, oldTags });
      }, (file, err) => this.fail(file, err));
      await TagRename.each(ready, async (edit) => {
        const written = await this.app.vault.process(edit.file, (data) => (data === edit.before ? edit.after : data));
        if (written === edit.after) {
          this.edits.push(edit);
          this.saved++;
        } else changed.push(edit.file); // edited in between: read it again
      }, ({ file }, err) => this.fail(file, err));
      todo = changed;
    }
    for (const file of todo) this.fail(file, new Error('it keeps changing'));
  }

  fail(file, err) {
    this.failed++;
    console.error(`Prose: could not rename a tag in ${file.path}`, err);
  }

  // Typing that is not saved yet would otherwise be missed.
  async saveOpen() {
    const views = this.app.workspace.getLeavesOfType('markdown').map(({ view }) => view);
    for (const view of views) if (view instanceof MarkdownView && view.file && !this.plugin.privateNotes.files.has(view.file)) await view.save();
  }

  async run() {
    const { tagList, tagIcons, blankNotes } = this.plugin;
    const move = (key) => this.rename(key).toLowerCase();
    this.old = { current: tagList.current, open: [...tagList.open], icons: tagIcons.chosen };
    await this.busy(() => tagList.hold(async () => {
      await this.saveOpen();
      const files = TagRename.notesWith(this.app, this.from);
      for (const note of blankNotes.notes.values()) if (note.tag) note.tag = this.rename(note.tag);
      for (const file of files) tagList.added.add(file); // stay listed meanwhile
      await this.editAll(files);
      await this.settle();
      if (!this.edits.length) return;
      // An icon chosen for a tag that already had the new name wins.
      const icons = Object.fromEntries(Object.entries(this.old.icons).map(([key, icon]) => [move(key), icon]));
      const kept = Object.entries(this.old.icons).filter(([key]) => move(key) === key);
      await this.restore({
        current: this.old.current && move(this.old.current),
        open: this.old.open.map(move),
        icons: { ...icons, ...Object.fromEntries(kept) },
      });
    }));
  }

  // Notes edited since the rename are left alone.
  async undo() {
    const { tagList, blankNotes } = this.plugin;
    let left = 0;
    this.saved = 0;
    this.total = this.edits.length;
    const back = new TagRename(this.plugin, this.to, this.from);
    await this.busy(() => tagList.hold(async () => {
      await this.saveOpen();
      for (const note of blankNotes.notes.values()) if (note.tag) note.tag = back.rename(note.tag);
      this.edits = this.edits.filter(({ file }) => this.app.vault.getFileByPath(file.path) === file);
      const undone = [];
      await TagRename.each(this.edits, async ({ file, before, after, oldTags }) => {
        const written = await this.app.vault.process(file, (data) => (data === after ? before : data));
        this.saved++;
        if (written === before) undone.push({ file, tags: oldTags });
        else left++;
      }, ({ file }, err) => {
        left++;
        console.error(`Prose: could not undo a rename in ${file.path}`, err);
      });
      this.edits = undone;
      await this.settle();
      await this.restore(this.old);
    }));
    return left;
  }

  // Waits until Obsidian has read the changed notes.
  async settle() {
    const isRead = ({ file, tags }) => {
      const found = TagRename.keys(this.app.metadataCache.getFileCache(file) ?? {});
      return found.size === tags.size && [...tags].every((tag) => found.has(tag));
    };
    for (let i = 0; i < 60 && !this.edits.every(isRead); i++) await sleep(50);
  }

  async restore({ current, open, icons }) {
    const { tagList, tagIcons } = this.plugin;
    tagList.open = new Set(open);
    this.app.saveLocalStorage(OPEN_TAGS, open);
    if (JSON.stringify(icons) !== JSON.stringify(tagIcons.chosen)) {
      tagIcons.chosen = icons;
      await this.plugin.updateData(() => ({ tagIcons: icons }));
    }
    tagList.select(current);
  }
}

const countNotes = (count) => `${count} ${count === 1 ? 'note' : 'notes'}`;

export class RenameTagModal extends Modal {
  constructor(plugin, tag) {
    super(plugin.app);
    this.plugin = plugin;
    this.tag = tag;
  }

  onOpen() {
    const { app, tag } = this;
    const { tagIcons, tagList } = this.plugin;
    this.modalEl.addClass('litegral-lock-modal');
    const box = this.contentEl.createDiv('litegral-lock-box');
    setIcon(box.createDiv('litegral-lock-tile'), tagIcons.find(tag) ?? 'hash');
    box.createDiv({ cls: 'litegral-lock-title', text: 'Rename tag' });
    const { length } = TagRename.notesWith(app, tag);
    const count = countNotes(length);
    const seconds = Math.round(length * 0.015); // Obsidian saves notes one after another
    const isParent = tagList.parents.has(tag.toLowerCase());
    box.createDiv({ cls: 'litegral-lock-text', text: `Changes it${isParent ? ' and its nested tags' : ''} in ${count}.${seconds > 2 ? ` This can take about ${seconds} seconds.` : ''}` });
    const form = box.createEl('form', 'litegral-lock-form');
    const input = form.createEl('input', { type: 'text', value: tag, attr: { 'aria-label': 'New name', autocomplete: 'off', spellcheck: 'false' } });
    const noteEl = form.createDiv({ cls: 'litegral-lock-note', attr: { role: 'status' } });
    const button = form.createEl('button', { cls: 'mod-cta', text: 'Rename', attr: { type: 'submit' } });
    const read = () => TagRename.clean(app, input.value);
    const check = async () => {
      const { value } = input;
      const name = await read();
      if (input.value !== value) return; // typed on meanwhile
      const key = name?.toLowerCase();
      const exists = key !== tag.toLowerCase() && tagList.tags.get(key);
      button.disabled = !name || name === tag;
      noteEl.setText(!name && value.trim() ? 'A tag can have letters, numbers, - and _, but not only numbers.'
        : exists ? `#${exists} already exists. The two become one tag.` : '');
    };
    input.addEventListener('input', check);
    form.addEventListener('submit', async (evt) => {
      evt.preventDefault();
      const name = await read();
      if (!name || name === tag || this.sent) return;
      this.sent = true;
      this.close();
      await this.plugin.create(() => this.rename(name));
    });
    check();
    input.focus({ preventScroll: true });
    input.setSelectionRange(tag.lastIndexOf('/') + 1, tag.length);
  }

  onClose() { this.contentEl.empty(); }

  async rename(name) {
    const job = new TagRename(this.plugin, this.tag, name);
    await job.run();
    const message = createFragment((el) => {
      el.createSpan({ text: `Renamed to #${name} in ${countNotes(job.edits.length)}.` });
      if (job.failed) el.createSpan({ text: ` ${countNotes(job.failed)} could not be changed safely.` });
      if (!job.edits.length) return;
      el.createEl('button', { cls: 'litegral-undo', text: 'Undo' }).addEventListener('click', () => this.plugin.create(async () => {
        const left = await job.undo();
        new Notice(left ? `Undone, except in ${countNotes(left)} edited since.` : 'Undone.');
      }), { once: true });
    });
    new Notice(message, 15000);
  }
}
