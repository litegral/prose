import { AbstractInputSuggest, FuzzySuggestModal, Modal, prepareSimpleSearch, setIcon } from 'obsidian';

// A list of templates to choose from, with a way to make one and to manage them.
export class TemplatePicker extends FuzzySuggestModal {
  constructor(templates, list) {
    super(templates.app);
    this.templates = templates;
    this.list = list;
    this.emptyStateText = list.length ? 'Nothing found' : 'No templates yet. Make one here, or right-click a note and choose Save as template.';
    this.setPlaceholder('Start from a template');
  }

  onOpen() {
    super.onOpen();
    this.modalEl.addClass('litegral-templates');
    const bar = this.modalEl.createDiv('litegral-templates-bar');
    const add = (icon, text, action) => {
      const button = bar.createEl('button', { cls: 'litegral-templates-button', attr: { type: 'button' } });
      setIcon(button.createSpan(), icon);
      button.createSpan({ text });
      button.addEventListener('click', () => {
        this.close();
        action();
      });
    };
    add('plus', 'New template', () => this.templates.make());
    if (this.list.length) add('layout-template', 'Manage templates', () => this.templates.manage());
  }

  getItems() {
    return this.list;
  }

  getItemText({ name, folder }) {
    return folder ? `${name} ${folder}` : name;
  }

  renderSuggestion({ item }, el) {
    el.addClass('litegral-templates-item');
    setIcon(el.createSpan('litegral-templates-icon'), 'file-text');
    el.createSpan({ text: item.name });
    if (item.folder) el.createSpan({ cls: 'litegral-templates-folder', text: item.folder });
  }

  onChooseItem(item, evt) {
    this.templates.start(item.file, evt);
  }
}

// Asks for the name of a template. submit(name) returns what is wrong with it, or nothing when done.
export class TemplateNameModal extends Modal {
  constructor(app, { title, name, button, submit }) {
    super(app);
    Object.assign(this, { heading: title, name, button, submit });
  }

  onOpen() {
    this.modalEl.addClass('litegral-template-name');
    this.setTitle(this.heading);
    const form = this.contentEl.createEl('form');
    const input = form.createEl('input', { type: 'text', value: this.name, attr: { placeholder: 'Name', 'aria-label': 'Name', spellcheck: 'false' } });
    const error = form.createDiv({ cls: 'litegral-template-error', attr: { role: 'alert' } });
    const row = form.createDiv('modal-button-container');
    const save = row.createEl('button', { cls: 'mod-cta', text: this.button, attr: { type: 'submit' } });
    input.addEventListener('input', () => error.setText(''));
    form.addEventListener('submit', async (evt) => {
      evt.preventDefault();
      if (save.disabled) return;
      save.disabled = true;
      let problem;
      try {
        problem = await this.submit(input.value.trim());
      } catch (err) {
        console.error('Prose: could not save a template', err);
        problem = err.message;
      }
      save.disabled = false;
      if (!problem) return this.close();
      error.setText(problem);
      input.focus();
    });
    input.focus();
    input.select();
  }

  onClose() {
    this.contentEl.empty();
  }
}

// Offers the folders of the vault under a text field.
export class FolderSuggest extends AbstractInputSuggest {
  constructor(app, input, onPick) {
    super(app, input);
    this.onSelect((folder) => {
      this.setValue(folder.path);
      this.close();
      onPick(folder.path);
    });
  }

  getSuggestions(query) {
    const fits = prepareSimpleSearch(query.trim());
    return this.app.vault.getAllFolders(false).filter(({ path }) => !query.trim() || fits(path)).sort((a, b) => a.path.localeCompare(b.path));
  }

  renderSuggestion(folder, el) {
    el.setText(folder.path);
  }
}
