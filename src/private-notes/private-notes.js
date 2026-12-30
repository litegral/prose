import { Component, MarkdownView, Notice, Platform, Setting, TFile, debounce, setIcon } from 'obsidian';
import { PRIVATE_KEYS } from '../events.js';
import {
  LOCK_MINUTES, createdLine, fromBase64, importAes, isLockedText, parseLocked, randomBytes, seal, toBase64,
  unseal, unwrapKey, wrapKey, writeLocked,
} from './encryption.js';
import { LockModal, buildLockBox, newPasswordError } from './lock-dialog.js';
import { HELLO_KEY, WindowsHello, isCanceled } from './windows-hello.js';

// Feature: notes locked with a password or Windows Hello. The readable text exists only in the open editor:
// the view is given decrypted text when it loads and encrypts it again before every save.
export class PrivateNotes extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
    this.hello = new WindowsHello(plugin.app);
    this.keys = new Map(); // key id -> { bytes, aes }, only while unlocked
    this.files = new Set(); // locked notes
    this.active = false;
    this.editing = new Set(); // embeds and canvas cards that were opened for editing
    this.busy = 0; // while above 0, keys are not dropped for lack of open notes
    this.lastUse = 0;
  }

  onload() {
    this.active = true;
    const { workspace, metadataCache, vault } = this.app;
    this.patchViews();
    this.registerEvent(metadataCache.on('changed', (file, data) => this.track(file, isLockedText(data))));
    this.registerEvent(vault.on('delete', (file) => this.files.delete(file)));
    this.registerEvent(workspace.on('file-menu', (menu, file) => this.addMenuItems(menu, file)));
    this.lockIfUnused = debounce(() => {
      if (this.keys.size && !this.busy && !this.openViews().length) this.dropKeys();
    }, 1500, true);
    for (const name of ['layout-change', 'file-open']) this.registerEvent(workspace.on(name, () => this.lockIfUnused()));

    const used = () => { this.lastUse = Date.now(); };
    const watch = (doc) => {
      for (const name of ['keydown', 'mousedown', 'wheel', 'touchstart']) this.registerDomEvent(doc, name, used, { capture: true, passive: true });
    };
    this.registerEvent(workspace.on('window-open', (win) => watch(win.doc)));
    watch(document);
    workspace.onLayoutReady(() => {
      const docs = new Set();
      workspace.iterateAllLeaves((leaf) => docs.add(leaf.view.containerEl.ownerDocument));
      docs.delete(document);
      docs.forEach(watch);
    });
    this.registerInterval(window.setInterval(() => {
      if (this.keys.size && !this.busy && Date.now() - this.lastUse > this.minutes() * 60000) this.lockAll();
    }, 10000));

    workspace.onLayoutReady(() => {
      if (!this.active) return;
      this.scanned = this.findLocked();
      this.scanned.then(() => this.plugin.tagList.update());
      // Notes that opened before this feature started.
      for (const view of this.markdownViews()) {
        if (view.file && !view.litegralPrivate && isLockedText(view.getViewData())) view.loadFileInternal(view.file, true);
      }
    });
  }

  // Open notes are saved and locked first; only then do the views go back to normal.
  async onunload() {
    const views = this.markdownViews().filter((view) => view.litegralPrivate);
    await this.lockAll();
    this.active = false;
    this.unpatch();
    for (const view of views) {
      this.reset(view);
      if (view.file) view.loadFileInternal(view.file, true);
    }
  }

  // Reads only notes that start like a locked one: a paragraph and a code block.
  async findLocked() {
    const { vault, metadataCache } = this.app;
    await Promise.all(vault.getMarkdownFiles().map(async (file) => {
      const shape = metadataCache.getFileCache(file)?.sections?.map(({ type }) => type).filter((type) => type !== 'yaml');
      if (!shape?.join().startsWith('paragraph,code')) return;
      const raw = await vault.cachedRead(file).catch(() => '');
      if (isLockedText(raw)) this.files.add(file);
    }));
  }

  minutes() { return this.plugin.lockMinutes ?? LOCK_MINUTES; }

  track(file, locked) {
    if (locked) this.files.add(file);
    else this.files.delete(file);
  }

  markdownViews() {
    const views = [];
    this.app.workspace.iterateAllLeaves(({ view }) => { if (view instanceof MarkdownView) views.push(view); });
    return views;
  }

  openViews() { return this.markdownViews().filter((view) => view.litegralPrivate?.open); }

  // ---- Reading and saving in the editor ----

  patchViews(feature = this) {
    const wrap = (proto, name, make) => {
      const own = Object.hasOwn(proto, name);
      const original = proto[name];
      const patched = make(original);
      proto[name] = patched;
      return () => {
        if (proto[name] !== patched) return; // another plugin patched on top; ours now passes through
        if (own) proto[name] = original;
        else delete proto[name];
      };
    };
    const undo = [
      wrap(MarkdownView.prototype, 'loadFileInternal', (original) => function (file, clear) {
        return feature.active ? feature.loadView(this, file, clear, original) : original.call(this, file, clear);
      }),
      wrap(MarkdownView.prototype, 'writeData', (original) => function (file, data, previous) {
        const isOpen = this.litegralPrivate?.open && this.litegralPrivate.file === file;
        return isOpen || (feature.active && feature.files.has(file) && !isLockedText(data)) ? feature.saveView(this, file, data, previous) : original.call(this, file, data, previous);
      }),
      wrap(MarkdownView.prototype, 'onUnloadFile', (original) => async function (file) {
        const result = await original.call(this, file); // saves
        if (this.litegralPrivate?.file === file) feature.reset(this);
        return result;
      }),
    ];
    undo.push(...this.patchEmbeds(wrap));
    const ipc = window.electron?.ipcRenderer;
    if (ipc) undo.push(wrap(ipc, 'send', (original) => function (channel, data, ...rest) {
      return original.call(this, channel, feature.withoutPicture(channel, data), ...rest);
    }));
    this.unpatch = () => undo.forEach((restore) => restore());
  }

  // When its window closes or loses focus, Obsidian saves the whole page as readable HTML, to show it at the next
  // start. While a private note is unlocked, it gets an empty page instead, which also replaces an earlier one.
  withoutPicture(channel, data) {
    if (!/snapshot/i.test(channel) || typeof data?.html !== 'string') return data;
    if (!this.keys.size && !this.busy && !this.openViews().length) return data;
    const page = new DOMParser().parseFromString(data.html, 'text/html');
    const [app, main, status] = ['app-container', 'horizontal-main-container', 'status-bar'].map((name) => {
      const el = page.createElement('div');
      el.className = name;
      return el;
    });
    app.append(main, status);
    page.body.replaceChildren(app);
    return { ...data, html: `<!DOCTYPE html>${page.documentElement.outerHTML}` };
  }

  // Canvas cards, embeds and hover previews load and save notes on their own, without a MarkdownView.
  // For private notes they only ever show the locked note, and never edit or save it.
  patchEmbeds(wrap, feature = this) {
    let proto;
    try {
      proto = Object.getPrototypeOf(this.app.embedRegistry.embedByExtension.md({ app: this.app, containerEl: createDiv(), state: {} }, null, ''));
      if (!['showEditor', 'save', 'writeData', 'loadContents'].every((name) => typeof proto[name] === 'function')) throw new Error('Unknown embed');
    } catch (err) {
      console.error('Prose: could not protect private notes in canvas cards', err);
      new Notice('This version of Obsidian works differently: do not edit private notes inside a canvas.', 0);
      return [];
    }
    const isPrivate = ({ file }) => feature.active && !!file && feature.files.has(file);
    return [
      wrap(proto, 'showEditor', (original) => function (...args) {
        if (isPrivate(this) || (feature.active && isLockedText(this.text ?? ''))) {
          new Notice('Open this private note in a tab to edit it.');
          return undefined;
        }
        feature.editing.add(this);
        return original.apply(this, args);
      }),
      // Obsidian hands every embed the text being typed in a tab.
      wrap(proto, 'loadContents', (original) => function (text, ...args) {
        return isPrivate(this) && !isLockedText(text) ? undefined : original.call(this, text, ...args);
      }),
      // A save also sends the card's text to the tabs that have the note open.
      wrap(proto, 'save', (original) => async function (...args) {
        return isPrivate(this) ? undefined : original.apply(this, args);
      }),
      wrap(proto, 'writeData', (original) => async function (file, data, previous) {
        if (feature.active && feature.files.has(file) && !isLockedText(data)) {
          this.lastSavedData = previous;
          new Notice(`"${file.basename}" is private, so the change made in the card was not saved.`, 0);
          return undefined;
        }
        return original.call(this, file, data, previous);
      }),
    ];
  }

  // Before a note is locked, cards that are editing it save and go back to showing it.
  async closeEmbedEditors(file) {
    for (const embed of this.editing) {
      if (embed.file !== file) continue;
      this.editing.delete(embed);
      if (!embed.editMode) continue;
      embed.requestSave?.cancel?.();
      await embed.save(embed.editMode.cm.state.doc.toString(), true);
      embed.showPreview();
    }
  }

  async loadView(view, file, clear, original) {
    const { vault } = this.app;
    const raw = await (file.saving ? vault.cachedRead(file) : vault.read(file));
    if (file !== view.file) return;
    if (!isLockedText(raw)) {
      this.files.delete(file);
      this.reset(view);
      return original.call(view, file, clear);
    }
    this.files.add(file);
    let locked;
    let text;
    let saved;
    try {
      locked = parseLocked(raw);
      const key = this.keys.get(locked.key.id);
      if (!key) return this.showLocked(view, file, locked);
      ({ text, saved } = await this.openText(locked));
    } catch (err) {
      console.error('Prose: could not open a locked note', err);
      if (file === view.file) this.showLocked(view, file, null);
      return;
    }
    if (file !== view.file) return;
    if (!this.keys.has(locked.key.id)) return this.showLocked(view, file, locked); // locked meanwhile
    const previous = view.lastSavedData;
    const wasOpen = view.litegralPrivate ? view.litegralPrivate.open : previous !== null;
    if (!clear && wasOpen && previous !== null && previous !== text && view.dirty && view.getViewData() !== text) {
      // Changed elsewhere while typing here: keep both, the other one as a locked copy.
      const path = vault.getAvailablePath(file.path.replace(/\.md$/, ' (other version)'), 'md');
      await vault.create(path, raw);
      new Notice(`"${file.basename}" was also changed elsewhere. That version was saved as a separate locked note.`);
      return;
    }
    this.showOpen(view, file);
    view.lastSavedData = text;
    if (clear || !wasOpen || previous !== text) view.setData(text, clear || !wasOpen);
    this.plugin.outline.update(view);
    if (saved === text) return;
    // Something was added to the file. It is part of the note now, so save it encrypted.
    view.lastSavedData = saved;
    view.requestSave();
    new Notice(`Text that was added to "${file.basename}" while it was locked is now at the end of the note.`);
  }

  async saveView(view, file, text, previous) {
    this.busy++;
    try {
      const raw = await this.encrypt(text, createdLine(text));
      await this.app.vault.modify(file, raw);
    } catch (err) {
      // Obsidian would keep a readable backup here, so this only warns.
      view.lastSavedData = previous;
      console.error('Prose: could not save a private note', err);
      new Notice(`Could not save "${file.basename}": ${err.message}. Keep it open and copy your text somewhere safe.`, 0);
      throw err;
    } finally {
      this.busy--;
    }
  }

  async encrypt(text, created) {
    const { wrapped } = this;
    const key = wrapped && this.keys.get(wrapped.id);
    if (!key) throw new Error('Private notes are locked');
    return writeLocked(wrapped, await seal(key.aes, new TextEncoder().encode(text), `note:${wrapped.id}`), created);
  }

  async decrypt(key, locked) {
    return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await unseal(key.aes, locked, `note:${locked.key.id}`));
  }

  // "saved" is the note as it was locked; "text" also has whatever was added to the file since.
  async openText(locked) {
    const open = (version) => {
      const key = this.keys.get(version.key.id);
      if (!key) throw new Error('Locked with another key');
      return this.decrypt(key, version);
    };
    const saved = await open(locked);
    const others = [];
    for (const version of locked.others) others.push(await open(version));
    const added = [...others.filter((other) => other !== saved).map((other) => `Other version:\n\n${other.trim()}`), locked.extra].filter(Boolean);
    return { saved, text: added.length ? `${[saved.trimEnd(), ...added].join('\n\n')}\n` : saved };
  }

  // ---- What the view shows ----

  reset(view) {
    view.litegralPrivate = null;
    view.contentEl.removeClass('litegral-is-locked');
    view.contentEl.querySelectorAll(':scope > .litegral-lock, :scope > .litegral-lock-now').forEach((el) => el.remove());
  }

  showOpen(view, file) {
    if (view.litegralPrivate?.open && view.litegralPrivate.file === file) return;
    this.reset(view);
    view.litegralPrivate = { file, open: true };
    const button = view.contentEl.createDiv({ cls: 'clickable-icon litegral-lock-now', attr: { 'aria-label': 'Lock now', role: 'button', tabindex: '0' } });
    setIcon(button, 'lock-open');
    button.addEventListener('click', () => this.lockAll());
    button.addEventListener('keydown', (evt) => { if (evt.key === 'Enter') this.lockAll(); });
  }

  // With lastSavedData at null, Obsidian never saves the emptied editor over the note.
  showLocked(view, file, locked) {
    this.reset(view);
    view.litegralPrivate = { file, open: false };
    view._pendingSave?.cancel();
    view.dirty = false;
    view.lastSavedData = null;
    view.clear();
    view.setData('', true);
    this.plugin.outline.update(view); // no heading of it stays in the page
    view.contentEl.addClass('litegral-is-locked');
    const screen = view.contentEl.createDiv('litegral-lock');
    const box = screen.createDiv('litegral-lock-box');
    if (!locked) {
      setIcon(box.createDiv('litegral-lock-tile'), 'lock');
      box.createDiv({ cls: 'litegral-lock-title', text: 'This note cannot be opened' });
      box.createDiv({ cls: 'litegral-lock-text', text: 'Its locked text is damaged or was edited. Restore an older copy of the file from a backup or File recovery.' });
      return;
    }
    const focused = document.activeElement;
    let wantsHello = false;
    const refocus = view.app.workspace.getActiveViewOfType(MarkdownView) === view;
    buildLockBox(box, {
      heading: file.basename,
      text: 'This note is locked',
      button: 'Unlock',
      fields: [['password', 'Password']],
      hello: this.helloFor(locked.key.id) && (() => this.unlockWithHello()),
      toggle: this.canOfferHello(locked.key.id).then((can) => can && 'Use Windows Hello next time'),
      submit: async (values) => {
        if (!(await this.unlock(values.password, locked.key))) return 'Wrong password.';
        wantsHello = !!values.toggle;
      },
      finish: async () => {
        await this.reveal(view);
        if (wantsHello) await this.tryEnableHello();
      },
    });
    if (!refocus) focused?.focus?.({ preventScroll: true });
  }

  // Every locked note on screen opens, and the one just unlocked gets the keyboard.
  async reveal(from) {
    this.busy++;
    try {
      for (const view of this.markdownViews()) {
        if (view.file && view.litegralPrivate && !view.litegralPrivate.open) await view.loadFileInternal(view.file, true);
      }
    } finally {
      this.busy--;
    }
    if (from?.litegralPrivate?.open) from.leaf.setEphemeralState({ focus: true });
  }

  // ---- Keys ----

  // The key new notes are locked with. If settings were lost, it comes from a note that is already locked.
  async loadWrapped() {
    this.wrapped ??= (await this.plugin.loadData())?.privateKey;
    if (!this.wrapped) await this.scanned;
    for (const file of this.wrapped ? [] : this.files) {
      try {
        this.wrapped = parseLocked(await this.app.vault.read(file)).key;
        break;
      } catch (err) { /* try the next one */ }
    }
    return this.wrapped;
  }

  async saveWrapped(wrapped) {
    await this.plugin.updateData({ privateKey: wrapped });
    this.wrapped = wrapped;
  }

  async addKey(id, bytes) {
    this.keys.set(id, { bytes, aes: await importAes(bytes) });
    this.lastUse = Date.now();
    this.lockIfUnused();
    this.app.workspace.trigger(PRIVATE_KEYS);
  }

  dropKeys() {
    this.keys.clear();
    this.app.workspace.trigger(PRIVATE_KEYS);
  }

  // The text of a locked note while unlocked, otherwise null.
  async peek(raw) {
    const locked = parseLocked(raw);
    const text = this.keys.has(locked.key.id) ? (await this.openText(locked)).text : null;
    return this.keys.has(locked.key.id) ? text : null; // may have been locked meanwhile
  }

  // The settings may hold a newer password for the same key than the note does.
  async unlock(password, noteKey) {
    const current = await this.loadWrapped();
    const candidates = noteKey && noteKey.id !== current?.id ? [noteKey] : [current, noteKey].filter(Boolean);
    for (const wrapped of candidates) {
      const bytes = await unwrapKey(wrapped, password);
      if (!bytes) continue;
      await this.addKey(wrapped.id, bytes);
      return true;
    }
    return false;
  }

  helloFor(id) {
    const saved = this.app.loadLocalStorage(HELLO_KEY);
    return Platform.isWin && saved?.id === id ? saved : null;
  }

  async canOfferHello(id) {
    return !this.helloFor(id) && (await this.loadWrapped())?.id === id && this.hello.supported();
  }

  async helloAes(signature) {
    return importAes(new Uint8Array(await crypto.subtle.digest('SHA-256', fromBase64(signature))));
  }

  async unlockWithHello() {
    const wrapped = await this.loadWrapped();
    const saved = this.helloFor(wrapped?.id);
    if (!saved) return 'Windows Hello is not set up on this device. Use your password.';
    const aes = await this.helloAes(await this.hello.sign(saved.challenge));
    const bytes = await unseal(aes, saved, `hello:${saved.id}`).catch(() => null);
    if (!bytes) return 'Windows Hello could not open the key. Use your password, then set it up again in settings.';
    await this.addKey(saved.id, bytes);
  }

  // Needs the key to be unlocked.
  async enableHello() {
    const { id } = this.wrapped;
    const { bytes } = this.keys.get(id);
    const challenge = toBase64(randomBytes(32));
    const aes = await this.helloAes(await this.hello.create(challenge));
    this.app.saveLocalStorage(HELLO_KEY, { id, challenge, ...(await seal(aes, bytes, `hello:${id}`)) });
  }

  async disableHello() {
    this.app.saveLocalStorage(HELLO_KEY, null);
    await this.hello.remove().catch(() => {}); // without the saved copy it opens nothing
  }

  // Resolves to true once notes can be locked: asks to choose a password the first time, or to unlock.
  async ensureKey(title, button) {
    const wrapped = await this.loadWrapped();
    if (!wrapped) return this.setUp();
    if (this.keys.has(wrapped.id)) return true;
    return new LockModal(this.app, {
      title,
      button,
      fields: [['password', 'Password']],
      hello: this.helloFor(wrapped.id) && (() => this.unlockWithHello()),
      submit: async ({ password }) => ((await this.unlock(password)) ? undefined : 'Wrong password.'),
    }).ask();
  }

  async setUp() {
    let wantsHello = false;
    const done = await new LockModal(this.app, {
      title: 'Choose a password',
      text: 'One password opens all your private notes.',
      note: 'If you forget it, nobody can recover your locked notes. Save it in a password manager.',
      button: 'Set password',
      fields: [['password', 'Password'], ['repeat', 'Repeat password']],
      // Asking Windows can take seconds, so the dialog does not wait for it.
      toggle: this.hello.supported().then((can) => can && 'Also unlock with Windows Hello'),
      toggleOn: true,
      submit: async (values) => {
        const error = newPasswordError(values);
        if (error) return error;
        const bytes = randomBytes(32);
        const id = toBase64(randomBytes(9));
        await this.saveWrapped(await wrapKey(id, bytes, values.password));
        await this.addKey(id, bytes);
        wantsHello = !!values.toggle;
      },
    }).ask();
    if (done && wantsHello) await this.tryEnableHello();
    return done;
  }

  async tryEnableHello() {
    try {
      await this.enableHello();
      new Notice('Windows Hello is ready.');
    } catch (err) {
      if (!isCanceled(err)) console.error('Prose: Windows Hello', err);
      new Notice(`Windows Hello was not set up${isCanceled(err) ? '' : ` (${err.message})`}. Your password still works, and you can try again in settings.`, 10000);
    }
  }

  // The key stays the same, so a note that misses the update still opens with this device's settings.
  async changePassword() {
    const current = await this.loadWrapped();
    const done = await new LockModal(this.app, {
      title: 'Change password',
      note: 'If you forget it, nobody can recover your locked notes.',
      button: 'Change password',
      fields: [['old', 'Current password'], ['password', 'New password'], ['repeat', 'Repeat new password']],
      submit: async (values) => {
        const error = newPasswordError(values);
        if (error) return error;
        const bytes = await unwrapKey(current, values.old);
        if (!bytes) return 'The current password is wrong.';
        await this.saveWrapped(await wrapKey(current.id, bytes, values.password));
      },
    }).ask();
    if (!done) return;
    const failed = [];
    for (const file of this.files) {
      try {
        await this.app.vault.process(file, (raw) => {
          if (!isLockedText(raw)) return raw;
          parseLocked(raw); // a damaged note is reported below
          return raw.replace(/^\{"v":\d+,"key":\{.*\}(?=\r?$)/gm, (line) => {
            const { key, ...rest } = JSON.parse(line);
            return JSON.stringify({ v: rest.v, key: key.id === current.id ? this.wrapped : key, iv: rest.iv, data: rest.data });
          });
        }, { mtime: file.stat.mtime });
      } catch {
        failed.push(file.basename);
      }
    }
    // Lock screens already showing still hold the old key copy.
    for (const view of this.markdownViews()) {
      if (view.file && view.litegralPrivate && !view.litegralPrivate.open) await view.loadFileInternal(view.file, true);
    }
    new Notice(failed.length ? `Password changed, but these notes could not be updated: ${failed.join(', ')}` : 'Password changed.');
  }

  // ---- Locking ----

  addMenuItems(menu, file) {
    if (!(file instanceof TFile) || file.extension !== 'md') return;
    const add = (title, icon, action) => menu.addItem((item) => item.setTitle(title).setIcon(icon).setSection('action')
      .onClick(() => action().catch((err) => {
        console.error('Prose: private notes', err);
        new Notice(`That did not work: ${err.message}`);
      })));
    if (this.files.has(file)) {
      if (this.keys.size) add('Lock now', 'lock', () => this.lockAll());
      add('Remove lock', 'lock-open', () => this.removeLock(file));
    } else {
      add('Lock note', 'lock', () => this.lockNote(file));
    }
  }

  // Saves what is being typed, so the file is up to date.
  async settle(file) {
    await this.closeEmbedEditors(file);
    for (const view of this.markdownViews()) if (view.file === file && view.dirty) await view.save();
  }

  async lockNote(file) {
    this.busy++;
    try {
      if (!(await this.ensureKey('Lock this note', 'Lock note'))) return;
      await this.settle(file);
      const text = await this.app.vault.read(file);
      if (isLockedText(text)) return;
      const raw = await this.encrypt(text, createdLine(text));
      // Never replace the note unless the locked version opens to exactly the same text.
      const locked = parseLocked(raw);
      if ((await this.decrypt(this.keys.get(locked.key.id), locked)) !== text) throw new Error('The locked copy did not match');
      this.plugin.blankNotes.forget(file);
      this.files.add(file); // from here on, editors save this note encrypted
      try {
        await this.app.vault.process(file, (now) => {
          if (now !== text) throw new Error('The note changed meanwhile. Try again');
          return raw;
        });
      } catch (err) {
        this.files.delete(file);
        throw err;
      }
      for (const view of this.markdownViews()) if (view.file === file) await view.loadFileInternal(file, false);
      await this.clearSnapshots(file.path);
      await this.lockAll();
    } finally {
      this.busy--;
      this.lockIfUnused();
    }
  }

  // Encrypted from the start, so no readable copy of it ever reaches the disk.
  async createNote() {
    this.busy++;
    try {
      if (!(await this.ensureKey('New private note', 'Create'))) return;
      const { vault, workspace, fileManager } = this.app;
      const folder = fileManager.getNewFileParent(workspace.getActiveFile()?.path ?? '', 'Untitled.md');
      const text = this.plugin.isOn('titles') ? '# ' : '';
      const file = await vault.create(vault.getAvailablePath(`${folder.isRoot() ? '' : `${folder.path}/`}Untitled`, 'md'), await this.encrypt(text));
      this.files.add(file);
      if (this.plugin.isOn('blankNotes')) this.plugin.blankNotes.add(file);
      const pos = { line: 0, ch: text.length };
      await workspace.getLeaf().openFile(file, { active: true, eState: { cursor: { from: pos, to: pos }, focus: true } });
    } finally {
      this.busy--;
      this.lockIfUnused();
    }
  }

  async removeLock(file) {
    this.busy++;
    try {
      const { key } = parseLocked(await this.app.vault.read(file));
      if (!this.keys.has(key.id)) {
        const hello = key.id === (await this.loadWrapped())?.id && this.helloFor(key.id);
        const done = await new LockModal(this.app, {
          title: 'Remove lock',
          text: 'The note becomes a normal note that anyone can read.',
          button: 'Remove lock',
          fields: [['password', 'Password']],
          hello: hello && (() => this.unlockWithHello()),
          submit: async ({ password }) => ((await this.unlock(password, key)) ? undefined : 'Wrong password.'),
        }).ask();
        if (!done) return;
      }
      await this.settle(file);
      const raw = await this.app.vault.read(file);
      const { text } = await this.openText(parseLocked(raw));
      await this.app.vault.process(file, (now) => {
        if (now !== raw) throw new Error('The note changed meanwhile. Try again');
        this.files.delete(file);
        for (const view of this.markdownViews()) if (view.file === file) this.reset(view);
        return text;
      });
      for (const view of this.markdownViews()) if (view.file === file) await view.loadFileInternal(file, false);
    } finally {
      this.busy--;
      this.lockIfUnused();
    }
  }

  async lockAll() {
    if (this.locking) return this.locking;
    this.locking = this.lockOpen().finally(() => { this.locking = null; });
    return this.locking;
  }

  async lockOpen() {
    const unsaved = (view) => view.lastSavedData !== null && view.getViewData() !== view.lastSavedData;
    try {
      // Again if something was typed while saving.
      for (let i = 0; i < 5; i++) {
        for (const view of this.openViews()) await view.save();
        if (!this.openViews().some(unsaved)) break;
      }
      if (this.openViews().some(unsaved)) throw new Error('A note is still being edited');
    } catch (err) {
      console.error('Prose: could not lock', err);
      new Notice('Private notes stay open because one could not be saved.');
      return;
    }
    const open = this.openViews();
    this.dropKeys();
    for (const view of open) {
      const { file } = view;
      this.showLocked(view, file, { key: this.wrapped });
      view.loadFileInternal(file, true); // for the key this note really uses
    }
  }

  // Readable older versions kept by the File recovery core plugin.
  async clearSnapshots(path) {
    const recovery = this.app.internalPlugins.plugins['file-recovery']?.instance;
    if (!recovery?.db) return;
    try {
      const store = recovery.db.transaction('backups', 'readwrite').objectStore('backups');
      for (let cursor = await store.openCursor(); cursor; cursor = await cursor.continue()) {
        if (cursor.value.path === path) await cursor.delete();
      }
      delete recovery.tsCache?.[path];
    } catch (err) {
      console.error('Prose: could not clear File recovery', err);
      new Notice('The note is locked, but File recovery may still hold older readable versions of it.', 0);
    }
  }

  // ---- Settings ----

  async addSettings(containerEl, redraw) {
    const passwordRow = new Setting(containerEl).setName('Password');
    const helloRow = Platform.isWin && !Platform.isMobile && new Setting(containerEl).setName('Windows Hello');
    new Setting(containerEl)
      .setName('Lock automatically')
      .setDesc('Private notes also lock when you close them.')
      .addDropdown((dropdown) => dropdown
        .addOptions({ 1: 'After 1 idle minute', 5: 'After 5 idle minutes', 15: 'After 15 idle minutes', 60: 'After 1 idle hour' })
        .setValue(String(this.minutes()))
        .onChange(async (value) => {
          this.plugin.lockMinutes = Number(value);
          await this.plugin.updateData({ lockMinutes: Number(value) });
        }));
    const act = (action) => async () => {
      this.busy++;
      try {
        await action();
      } finally {
        this.busy--;
        this.lockIfUnused();
        redraw();
      }
    };
    const wrapped = await this.loadWrapped();
    passwordRow
      .setDesc(wrapped ? 'One password opens all your private notes.' : 'Not set yet. You choose it when you lock your first note, or here.')
      .addButton((button) => button
        .setButtonText(wrapped ? 'Change' : 'Set password')
        .onClick(act(() => (wrapped ? this.changePassword() : this.setUp()))));
    if (!helloRow) return;
    helloRow.setDesc('Checking...');
    const supported = await this.hello.supported();
    if (!supported || !wrapped) {
      helloRow.setDesc(supported ? 'Set a password first.' : 'Not available on this device.').setDisabled(true);
      return;
    }
    helloRow
      .setDesc('Unlock with your face, fingerprint or PIN on this device. Your password keeps working.')
      .addToggle((toggle) => toggle
        .setValue(!!this.helloFor(wrapped.id))
        .onChange((on) => act(async () => {
          if (!on) await this.disableHello();
          else if (await this.ensureKey('Set up Windows Hello', 'Continue')) await this.tryEnableHello();
        })()));
  }
}
