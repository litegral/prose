import { Modal, setIcon } from 'obsidian';
import { LOCK_MIN_PASSWORD } from './encryption.js';
import { isCanceled } from './windows-hello.js';

// Opened with ask(): resolves once submit succeeds, or to null when closed.
export class LockModal extends Modal {
  // fields: [name, placeholder]; submit(values) returns an error text to show, or nothing when done.
  constructor(app, { title, text, note, button, fields, hello, toggle, toggleOn, submit }) {
    super(app);
    Object.assign(this, { heading: title, text, note, button, fields, hello, toggle, toggleOn, submit });
    this.done = false;
  }

  ask() {
    return new Promise((resolve) => {
      this.resolve = resolve;
      this.open();
    });
  }

  onOpen() {
    this.modalEl.addClass('litegral-lock-modal');
    const box = this.contentEl.createDiv('litegral-lock-box');
    buildLockBox(box, this);
  }

  finish() {
    this.done = true;
    this.close();
  }

  onClose() {
    this.contentEl.empty();
    this.resolve?.(this.done || null);
  }
}

// Shared look of the lock screen and the dialogs. options.finish runs after success.
export function buildLockBox(box, options) {
  const { heading, text, note, button, fields, hello, toggle, toggleOn, submit } = options;
  setIcon(box.createDiv('litegral-lock-tile'), 'lock');
  box.createDiv({ cls: 'litegral-lock-title', text: heading });
  if (text) box.createDiv({ cls: 'litegral-lock-text', text });
  const errorEl = createDiv({ cls: 'litegral-lock-error', attr: { role: 'alert' } });
  let busy = false;
  const run = async (action) => {
    if (busy) return;
    busy = true;
    box.addClass('is-busy');
    errorEl.setText('');
    let error;
    try {
      error = await action();
    } catch (err) {
      if (!isCanceled(err)) {
        console.error('Prose: private notes', err);
        error = err.message;
      }
      error ??= '';
    }
    busy = false;
    box.removeClass('is-busy');
    if (error === undefined) return options.finish?.();
    errorEl.setText(error);
    if (error) box.querySelector('input[type="password"]')?.select();
  };

  if (hello) {
    const helloEl = box.createEl('button', { cls: 'mod-cta litegral-lock-hello', attr: { type: 'button' } });
    setIcon(helloEl.createSpan('litegral-lock-icon'), 'scan-face');
    helloEl.createSpan({ text: 'Unlock with Windows Hello' });
    helloEl.addEventListener('click', () => run(hello));
    box.createDiv({ cls: 'litegral-lock-or', text: 'or' });
  }
  const form = box.createEl('form', 'litegral-lock-form');
  const inputs = fields.map(([name, placeholder]) => form.createEl('input', {
    type: 'password', placeholder, attr: { name, 'aria-label': placeholder, autocomplete: 'off', spellcheck: 'false' },
  }));
  let checkbox;
  const toggleEl = form.createEl('label', 'litegral-lock-toggle');
  toggleEl.hide();
  Promise.resolve(toggle).then((label) => { // may need to ask Windows first
    if (!label) return;
    checkbox = toggleEl.createEl('input', { type: 'checkbox' });
    checkbox.checked = !!toggleOn;
    toggleEl.createSpan({ text: label });
    toggleEl.show();
  });
  if (note) form.createDiv({ cls: 'litegral-lock-note', text: note });
  form.appendChild(errorEl);
  form.createEl('button', { cls: hello ? '' : 'mod-cta', text: button, attr: { type: 'submit' } });
  form.addEventListener('submit', (evt) => {
    evt.preventDefault();
    const values = Object.fromEntries(inputs.map((input) => [input.name, input.value]));
    run(async () => {
      const error = await submit({ ...values, toggle: checkbox?.checked });
      if (error === undefined) for (const input of inputs) input.value = '';
      return error;
    });
  });
  (box.querySelector('.litegral-lock-hello') ?? inputs[0]).focus({ preventScroll: true });
}

export function newPasswordError({ password, repeat }) {
  if (password.length < LOCK_MIN_PASSWORD) return `Use at least ${LOCK_MIN_PASSWORD} characters.`;
  if (password !== repeat) return 'The passwords do not match.';
}
