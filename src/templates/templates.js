import { Component, Keymap, MarkdownView, Notice, Setting, TFile, TFolder, Vault, editorInfoField, normalizePath, parseYaml, setIcon } from 'obsidian';
import { MapMode, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { UNTITLED, templateCheck, templateFolders, titleIn, toFilename } from '../notes.js';
import { isLockedText } from '../private-notes/encryption.js';
import { FolderSuggest, TemplateNameModal, TemplatePicker } from './template-dialogs.js';
import { TITLE_LINE, fillDates, insertedText, startNote, takeSlots, titleAt, toTemplate, usesTemplater } from './template-text.js';

const FOLDER = 'Templates'; // made when there is none
const LABEL = 'litegral-template-label';

// Feature: notes to start from. They are the ones in the folder of Obsidian's own Templates or of Templater, so
// existing ones just show up, and they keep working without Prose.
export class Templates extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
  }

  onload() {
    const { vault, workspace } = this.app;
    this.waiting = null; // { file, slots }: a new note whose title goes to more places once it is typed
    this.registerEvent(workspace.on('file-menu', (menu, file) => this.addMenuItems(menu, file)));
    this.plugin.addEditorExtension(this, EditorView.updateListener.of((update) => this.onUpdate(update)));
    this.registerEvent(vault.on('rename', (file) => {
      if (this.waiting?.file === file && !this.plugin.isOn('titles')) this.fillTitle(file.basename);
      this.markViews();
    }));
    for (const name of ['file-open', 'layout-change']) this.registerEvent(workspace.on(name, () => this.markViews()));
    workspace.onLayoutReady(() => this.markViews());
    this.register(() => {
      this.waiting = null;
      this.eachView((view) => view.contentEl.querySelectorAll(`.${LABEL}`).forEach((el) => el.remove()));
    });
    this.addCommand('new-from-template', 'New note from template', () => this.choose());
    this.addCommand('save-as-template', 'Save note as template', (checking) => {
      const file = workspace.getActiveFile();
      if (!this.canSave(file)) return false;
      if (!checking) this.save(file);
      return true;
    }, true);
  }

  addCommand(id, name, action, isChecked = false) {
    const command = this.plugin.addCommand({ id, name, [isChecked ? 'checkCallback' : 'callback']: action });
    this.register(() => this.plugin.removeCommand?.(command.id.replace(`${this.plugin.manifest.id}:`, '')));
  }

  // ---- where they are ----

  get core() {
    return this.app.internalPlugins?.plugins?.templates;
  }

  get templater() {
    return this.app.plugins?.plugins?.['templater-obsidian'];
  }

  get formats() {
    return this.core?.instance?.options ?? {};
  }

  // { file, name, folder }, by name. "folder" is the one inside the templates folder.
  list() {
    const found = new Map();
    for (const path of templateFolders(this.app)) {
      const root = this.app.vault.getFolderByPath(path);
      if (root) Vault.recurseChildren(root, (file) => {
        if (!(file instanceof TFile) || file.extension !== 'md' || found.has(file)) return;
        found.set(file, { file, name: file.basename, folder: file.parent === root ? '' : file.parent.path.slice(path.length + 1) });
      });
    }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) || a.file.path.localeCompare(b.file.path));
  }

  // The folder for new templates. Without one, it is made and set in Obsidian's own Templates.
  async ensureFolder() {
    const { vault } = this.app;
    let [path] = templateFolders(this.app);
    if (!path) {
      path = vault.getRoot().children.find((one) => one instanceof TFolder && one.name.toLowerCase() === FOLDER.toLowerCase())?.path ?? FOLDER;
      await this.setFolder(path);
    }
    return vault.getFolderByPath(path) ?? vault.createFolder(path);
  }

  async setFolder(path) {
    const { core } = this;
    if (!core?.instance) throw new Error('Obsidian\'s Templates plugin was not found');
    if (!core.enabled) await core.enable(true);
    core.instance.options.folder = path;
    await core.saveData(core.instance.options);
    this.plugin.refreshLists();
    this.markViews();
  }

  // ---- making them ----

  canSave(file) {
    return file instanceof TFile && file.extension === 'md' && !this.plugin.privateNotes.files.has(file) && !templateCheck(this.app)(file);
  }

  addMenuItems(menu, file) {
    if (this.canSave(file)) menu.addItem((item) => item.setTitle('Save as template').setIcon('layout-template').setSection('action').onClick(() => this.save(file)));
  }

  // The user is to choose the name, so nothing is written before that.
  askName(title, name, button, getText) {
    new TemplateNameModal(this.app, {
      title,
      name,
      button,
      submit: async (typed) => {
        const basename = toFilename(typed);
        if (!basename) return 'Type a name.';
        const text = await getText();
        const folder = await this.ensureFolder();
        if (folder.children.some((one) => one.name.toLowerCase() === `${basename}.md`.toLowerCase())) return 'There is already a template with this name.';
        const file = await this.app.vault.create(normalizePath(`${folder.path}/${basename}.md`), text);
        if (name) this.sayCreated(file);
        else await this.edit(file, { cursor: { from: { line: 2, ch: 0 }, to: { line: 2, ch: 0 } }, focus: true });
      },
    }).open();
  }

  make() {
    this.askName('New template', '', 'Create', () => `${TITLE_LINE}\n\n`);
  }

  save(file) {
    this.askName('Save as template', file.basename, 'Save', async () => {
      let open = null;
      this.eachView((view) => { if (view.file === file) open = view; });
      const raw = await this.app.vault.read(file);
      if (isLockedText(raw) || this.plugin.privateNotes.files.has(file)) throw new Error('A private note cannot be a template.');
      return toTemplate(open?.getViewData() ?? raw, file.basename);
    });
  }

  sayCreated(file) {
    const notice = new Notice(createFragment((text) => {
      text.appendText('Saved as template. ');
      text.createEl('a', { text: 'Edit', attr: { role: 'button', tabindex: '0' } }).addEventListener('click', () => {
        notice.hide();
        this.edit(file);
      });
    }), 8000);
  }

  edit(file, eState) {
    return this.app.workspace.getLeaf().openFile(file, { active: true, eState });
  }

  manage() {
    const { media } = this.plugin;
    if (this.plugin.isOn('media') && media.button) return media.open('template');
    const folder = this.app.vault.getFolderByPath(templateFolders(this.app)[0] ?? '');
    const explorer = this.app.internalPlugins?.getEnabledPluginById?.('file-explorer');
    if (folder && explorer?.revealInFolder) explorer.revealInFolder(folder);
    else new Notice('Turn on Media in the settings of Prose to manage templates.');
  }

  // ---- using them ----

  choose() {
    new TemplatePicker(this, this.list()).open();
  }

  // Templater's own code runs only through Templater. Without it, the note would be full of code.
  canRun(file, method) {
    if (typeof this.templater?.templater?.[method] === 'function') return true;
    new Notice(`"${file.basename}" needs the Templater plugin. Turn it on to use this template.`);
    return false;
  }

  start(template, evt) {
    return this.plugin.create(() => this.createNote(template, evt ? Keymap.isModEvent(evt) : false));
  }

  async createNote(template, where) {
    const { vault, workspace, fileManager } = this.app;
    const raw = await vault.read(template);
    const isScript = usesTemplater(raw);
    if (isScript && !this.canRun(template, 'create_new_note_from_template')) return;
    let folder = fileManager.getNewFileParent(workspace.getActiveFile()?.path ?? '', 'Untitled.md');
    if (templateCheck(this.app)({ path: `${folder.path}/` })) folder = vault.getRoot(); // a template is open, and new notes go beside the open one
    const hasTitles = this.plugin.isOn('titles');
    const tag = this.plugin.tagList.shown(); // as with any note made in a tag's list
    const begin = (text) => {
      const note = hasTitles ? startNote(text, template.basename, this.formats) : { title: null, ...takeSlots(fillDates(text.replace(/\r\n?/g, '\n'), this.formats)) };
      if (tag) note.text = `${note.text.trimEnd()}${/#[ \t]*$/.test(note.text.trimEnd()) ? ' ' : ''}\n\n#${tag}`;
      return note;
    };
    const pathFor = (title) => vault.getAvailablePath(normalizePath(`${folder.path}/${(title && toFilename(title)) || 'Untitled'}`), 'md');

    let file;
    let note;
    if (isScript) {
      file = await this.templater.templater.create_new_note_from_template(template, folder, 'Untitled', false);
      if (!file) return; // cancelled, or Templater has said what is wrong
      const made = await vault.read(file);
      if (UNTITLED.test(file.basename)) {
        note = begin(made);
        await vault.process(file, (now) => (now === made ? note.text : now));
        if (note.title) await fileManager.renameFile(file, pathFor(note.title));
      } else {
        note = { text: made, slots: [], title: file.basename, caret: null }; // the script named it
      }
    } else {
      note = begin(raw);
      file = await vault.create(pathFor(note.title), note.text);
    }

    const isTemporary = !note.title && this.plugin.isOn('blankNotes');
    if (isTemporary) this.plugin.blankNotes.add(file, { text: note.text });
    const leaf = workspace.getLeaf(where);
    await leaf.openFile(file, { active: true, eState: this.cursorFor(note, hasTitles) });
    const { view } = leaf;
    if (!(view instanceof MarkdownView) || view.file !== file) return;
    if (note.slots.length && view.getViewData() === note.text) this.waiting = { file, view, slots: note.slots };
    if (isScript && /tp\.file\.cursor/.test(note.text)) { // the template says where the cursor goes
      await this.templater.editor_handler?.jump_to_next_cursor_location?.(file, true);
      if (isTemporary) this.plugin.blankNotes.add(file, { text: view.getViewData() });
    }
  }

  cursorFor({ text, caret }, hasTitles) {
    if (!hasTitles) return { rename: 'all' };
    if (caret === null) return { focus: true };
    const before = text.slice(0, caret).split('\n');
    const pos = { line: before.length - 1, ch: before.at(-1).length };
    return { cursor: { from: pos, to: pos }, focus: true, focusOnMobile: true };
  }

  // Replaces what was typed after / with the template.
  async insert(template, editor, from, to) {
    const { activeEditor } = this.app.workspace;
    if (activeEditor?.editor !== editor) return;
    const { file } = activeEditor;
    const typed = editor.getRange(from, to);
    const raw = await this.app.vault.read(template);
    if (this.app.workspace.activeEditor?.file !== file || editor.getRange(from, to) !== typed) return; // went on typing
    if (usesTemplater(raw)) {
      if (!this.canRun(template, 'append_template_to_active_file')) return;
      editor.replaceRange('', from, to, 'input');
      await this.templater.templater.append_template_to_active_file(template);
      return;
    }
    const title = (editor.cm && titleIn(editor.cm.state.doc)?.title) || file?.basename || '';
    const { properties, body } = insertedText(raw, template.basename, title, this.formats);
    const line = editor.getLine(from.line);
    const text = `${line.slice(0, from.ch).trim() && body ? '\n' : ''}${body}${line.slice(to.ch).trim() ? '\n' : ''}`;
    const rows = text.split('\n');
    editor.transaction({
      changes: [{ from, to, text }],
      selection: { from: { line: from.line + rows.length - 1, ch: rows.length > 1 ? rows.at(-1).length : from.ch + text.length } },
    });
    if (!properties) return;
    try {
      const values = parseYaml(properties);
      if (values && Object.keys(values).length) activeEditor.metadataEditor?.insertProperties?.(values);
    } catch {
      new Notice('The properties of this template could not be read, so they were left out.');
    }
  }

  // ---- the title of a new note, in the other places that show it ----

  onUpdate(update) {
    const { waiting } = this;
    if (!waiting || update.view !== waiting.view.editor?.cm) return;
    if (update.state.field(editorInfoField, false)?.file !== waiting.file) {
      this.waiting = null;
      return;
    }
    if (update.docChanged) waiting.slots = waiting.slots.map((at) => update.changes.mapPos(at, 1, MapMode.TrackDel)).filter((at) => at !== null);
    if (!this.plugin.isOn('titles')) return;
    const title = titleIn(update.state.doc);
    const lostFocus = update.focusChanged && !update.view.hasFocus;
    if (title?.h1 && (lostFocus || update.state.doc.lineAt(update.state.selection.main.head).number !== title.line)) {
      window.setTimeout(() => { if (this.waiting === waiting) this.fillTitle(title.title); }, 0);
    }
  }

  fillTitle(title) {
    const { view, file, slots } = this.waiting;
    this.waiting = null;
    const cm = view.editor?.cm;
    if (!cm || view.file !== file || !slots.length) return;
    const text = cm.state.doc.toString();
    cm.dispatch({
      changes: slots.map((at) => ({ from: at, insert: titleAt(text, at, title) })),
      annotations: Transaction.addToHistory.of(false), // undo is for what the user typed
    });
  }

  // ---- the label on an open template ----

  eachView(action) {
    this.app.workspace.iterateAllLeaves(({ view }) => { if (view instanceof MarkdownView) action(view); });
  }

  // A template looks like a note but is not in the list, so it says what it is.
  markViews() {
    const isTemplate = templateCheck(this.app);
    this.eachView((view) => {
      const place = view.inlineTitleEl;
      let label = view.contentEl.querySelector(`.${LABEL}`);
      if (!view.file || !isTemplate(view.file) || !place?.parentElement) return label?.remove();
      if (!label) {
        label = createDiv({ cls: LABEL, attr: { contenteditable: 'false' } });
        setIcon(label.createSpan(), 'layout-template');
        label.createSpan();
      }
      label.lastElementChild.setText(`Template · ${view.file.basename}`);
      if (label.nextElementSibling !== place) place.before(label);
    });
  }

  // ---- settings ----

  addSettings(containerEl) {
    const setting = new Setting(containerEl).setName('Templates folder');
    const own = this.core?.enabled && this.core.instance?.options?.folder;
    const theirs = this.templater?.settings?.templates_folder;
    if (!own && theirs) {
      setting.setDesc('Set in the settings of Templater.').addText((text) => text.setValue(theirs).setDisabled(true));
      return;
    }
    const describe = (text) => setting.setDesc(text);
    const usual = 'The same as in Obsidian\'s own Templates. Prose makes one when you save your first template.';
    describe(usual);
    setting.addText((text) => {
      const save = async (value) => {
        const path = value.trim() && normalizePath(value.trim());
        if (path && (path === '/' || !this.app.vault.getFolderByPath(path))) return void describe('There is no such folder.');
        describe(usual);
        if (path !== (this.core?.instance?.options?.folder ?? '')) await this.plugin.create(() => this.setFolder(path));
      };
      text.setPlaceholder(FOLDER).setValue(own || '');
      text.inputEl.addEventListener('change', () => save(text.getValue()));
      new FolderSuggest(this.app, text.inputEl, save);
    });
  }
}
