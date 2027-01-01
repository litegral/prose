import { Modal, Notice, setIcon } from 'obsidian';

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const countFiles = (files) => count(files.length, files.every(({ extension }) => extension === 'md') ? 'note' : 'item');

// Goes on when one file fails, and says so at the end.
export async function deleteFiles(app, files) {
  let failed = 0;
  for (const file of files) {
    if (app.vault.getAbstractFileByPath(file.path) !== file) continue; // gone meanwhile
    try {
      await app.fileManager.trashFile(file);
    } catch (err) {
      console.error('Prose: could not delete', err);
      failed++;
    }
  }
  if (failed) new Notice(`Could not delete ${count(failed, 'file')}`);
}

const WHERE = { // Obsidian's setting for deleted files
  system: (they) => `${they} to the system trash.`,
  local: (they) => `${they} to the vault's .trash folder.`,
  none: () => 'This cannot be undone.',
};

// Asks once for all selected notes.
export class DeleteModal extends Modal {
  constructor(app, files, onDelete) {
    super(app);
    this.files = files;
    this.onDelete = onDelete;
  }

  // Attachments that only these notes use. Obsidian has a setting for them: always, ask or never.
  static extras(app, files) {
    const { resolvedLinks } = app.metadataCache;
    const paths = new Set(files.map(({ path }) => path));
    const found = new Set(files.flatMap(({ path }) => Object.keys(resolvedLinks[path] ?? {})));
    let links = 0; // other notes that link to these
    for (const [path, targets] of Object.entries(resolvedLinks)) {
      if (paths.has(path)) continue;
      if (Object.keys(targets).some((target) => paths.has(target))) links++;
      for (const target of Object.keys(targets)) found.delete(target);
    }
    const attachments = [...found].filter((path) => !paths.has(path)).map((path) => app.vault.getFileByPath(path))
      .filter((file) => file && !['md', 'canvas', 'base'].includes(file.extension));
    const setting = app.vault.getConfig?.('deleteUnlinkedAttachments') ?? 'never';
    return {
      links,
      always: setting === 'always' ? attachments : [],
      ask: setting === 'ask' ? attachments : [],
    };
  }

  onOpen() {
    const { app, files } = this;
    const { links, always, ask } = DeleteModal.extras(app, files);
    this.modalEl.addClass('litegral-lock-modal');
    const box = this.contentEl.createDiv('litegral-lock-box');
    setIcon(box.createDiv('litegral-lock-tile'), 'trash-2');
    box.createDiv({ cls: 'litegral-lock-title', text: `Delete ${countFiles(files)}?` });
    const trash = app.fileManager.getTrashOption?.() ?? app.vault.getConfig?.('trashOption');
    const lines = [
      WHERE[trash]?.('They move'),
      links && `${count(links, 'other note')} ${links === 1 ? 'links' : 'link'} to them.`,
      always.length && `${count(always.length, 'attachment')} only they use ${always.length === 1 ? 'goes' : 'go'} too.`,
    ];
    box.createDiv({ cls: 'litegral-lock-text', text: lines.filter(Boolean).join(' ') });
    const form = box.createEl('form', 'litegral-lock-form');
    let check = null;
    if (ask.length) {
      const label = form.createEl('label', 'litegral-delete-check');
      check = label.createEl('input', { type: 'checkbox' });
      label.appendText(`Also delete ${count(ask.length, 'attachment')} only they use`);
    }
    const button = form.createEl('button', { cls: 'mod-warning', text: 'Delete', attr: { type: 'submit' } });
    form.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => this.close());
    form.addEventListener('submit', (evt) => {
      evt.preventDefault();
      if (this.sent) return;
      this.sent = true;
      this.close();
      this.onDelete([...always, ...(check?.checked ? ask : [])]);
    });
    window.setTimeout(() => button.focus({ preventScroll: true })); // after Obsidian has picked the first field
  }

  onClose() {
    this.contentEl.empty();
  }
}
