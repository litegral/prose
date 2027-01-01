import { Component, MarkdownView, Notice, Platform, setIcon } from 'obsidian';
import { PRIVATE_KEYS } from '../events.js';

const HIDDEN = 'litegral-quiet-properties'; // body class
const PART_OF_IT = '.litegral-properties, .litegral-properties-button, .menu, .suggestion-container, .modal-container, .tooltip, .notice';

// Feature: the properties of a note wait behind a small button in its corner, instead of standing above the text.
// The button shows Obsidian's own editor for them, moved into a panel, so everything about it works as usual.
export class Properties extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
  }

  onload() {
    const { workspace } = this.app;
    this.views = new Map(); // view -> { button, stop }
    this.opened = null; // { view, panel, stop }
    document.body.addClass(HIDDEN);
    for (const name of ['file-open', 'layout-change']) this.registerEvent(workspace.on(name, () => this.update()));
    this.registerEvent(workspace.on(PRIVATE_KEYS, () => this.close()));
    workspace.onLayoutReady(() => this.update());
    const command = this.plugin.addCommand({
      id: 'show-properties',
      name: 'Show note properties',
      checkCallback: (checking) => {
        const view = workspace.getActiveViewOfType(MarkdownView);
        if (!view || !this.views.has(view) || !this.canShow(view)) return false;
        if (!checking) this.toggle(view);
        return true;
      },
    });
    this.register(() => {
      this.close();
      for (const view of [...this.views.keys()]) this.leave(view);
      document.body.removeClass(HIDDEN);
      this.plugin.removeCommand?.(command.id.replace(`${this.plugin.manifest.id}:`, ''));
    });
  }

  update() {
    const views = new Set();
    this.app.workspace.iterateAllLeaves(({ view }) => { if (view instanceof MarkdownView && view.metadataEditor?.containerEl && view.inlineTitleEl) views.add(view); });
    for (const view of [...this.views.keys()]) if (!views.has(view)) this.leave(view);
    for (const view of views) {
      if (!this.views.has(view)) this.enter(view);
      this.mark(view);
    }
    const { opened } = this;
    // Obsidian takes its editor back when the note changes to reading or editing.
    if (opened && (opened.view.file !== opened.file || !opened.panel.contains(opened.view.metadataEditor.containerEl))) this.close();
  }

  enter(view) {
    const { metadataEditor: editor } = view;
    // On a phone it stands beside the menu at the top.
    const place = Platform.isPhone && view.actionsEl ? view.actionsEl : view.contentEl;
    const button = place.createDiv({ cls: 'clickable-icon litegral-properties-button', attr: { 'aria-label': 'Properties', role: 'button', tabindex: '0', 'aria-expanded': 'false' } });
    if (place !== view.contentEl) {
      button.addClass('view-action');
      place.prepend(button);
    }
    setIcon(button, 'info');
    button.addEventListener('click', () => this.toggle(view));
    button.addEventListener('keydown', (evt) => {
      if (evt.key !== 'Enter' && evt.key !== ' ') return;
      evt.preventDefault();
      this.toggle(view);
    });
    const observer = new MutationObserver(() => this.mark(view));
    observer.observe(editor.containerEl, { attributes: true, attributeFilter: ['data-property-count', 'class'] });
    if (view.editMode?.editorEl) observer.observe(view.editMode.editorEl, { attributes: true, attributeFilter: ['class'] }); // source mode sends no event
    // Adding one, from a command or by typing ---, puts the cursor in it, so it has to be in sight.
    const original = editor.addProperty;
    const patched = (...args) => {
      if (this.isUsable(view)) this.open(view);
      return original.apply(editor, args);
    };
    if (typeof original === 'function') editor.addProperty = patched;
    // Whatever Obsidian is set to, the text does not show them: neither as a block, nor as they are written.
    if (typeof view.getPropertiesDisplay === 'function' && typeof view.updatePropertiesDisplay === 'function') {
      view.getPropertiesDisplay = () => 'visible';
      view.updatePropertiesDisplay();
    }
    this.views.set(view, {
      button,
      stop: () => {
        if (Object.hasOwn(view, 'getPropertiesDisplay')) {
          delete view.getPropertiesDisplay;
          view.updatePropertiesDisplay();
        }
        observer.disconnect();
        if (editor.addProperty === patched) delete editor.addProperty;
        button.remove();
      },
    });
  }

  leave(view) {
    if (this.opened?.view === view) this.close();
    this.views.get(view).stop();
    this.views.delete(view);
  }

  // Not where the properties are part of the text, and not where they cannot be read: Obsidian then says so in the note.
  isUsable(view) {
    const isSource = view.getMode() === 'source' && view.editMode?.sourceMode;
    return !!view.file && !isSource && !view.metadataEditor.containerEl.hasClass('mod-error') && !view.contentEl.hasClass('litegral-is-locked');
  }

  canShow(view) {
    return this.isUsable(view) && !!view.metadataEditor.properties?.length;
  }

  mark(view) {
    const { button } = this.views.get(view);
    const isOpen = this.opened?.view === view;
    if (isOpen && !this.isUsable(view)) this.close();
    button.toggle(isOpen || this.canShow(view));
    if (this.opened?.view === view) this.opened.removeAll?.toggle(!!view.metadataEditor.properties?.length);
  }

  toggle(view) {
    if (this.opened?.view === view) this.close(true);
    else this.open(view);
  }

  open(view) {
    if (this.opened?.view === view) return;
    this.close();
    const { contentEl, metadataEditor: { containerEl } } = view;
    const { button } = this.views.get(view);
    const doc = contentEl.ownerDocument;
    const panel = createDiv({ cls: 'litegral-properties', attr: { role: 'dialog', tabindex: '-1' } });
    contentEl.append(panel);
    panel.append(containerEl);
    const removeAll = this.addRemoveAll(view, panel);
    const onLeave = (evt) => { if (!evt.target.closest?.(PART_OF_IT)) this.close(); };
    const onKey = (evt) => {
      if (evt.key !== 'Escape' || evt.isComposing || evt.defaultPrevented || doc.querySelector('.menu, .suggestion-container, .modal-container')) return;
      evt.preventDefault();
      evt.stopPropagation();
      this.close(true);
    };
    doc.addEventListener('mousedown', onLeave, true);
    doc.addEventListener('focusin', onLeave);
    doc.addEventListener('keydown', onKey, true);
    this.opened = {
      view,
      panel,
      removeAll,
      file: view.file,
      stop: () => {
        doc.removeEventListener('mousedown', onLeave, true);
        doc.removeEventListener('focusin', onLeave);
        doc.removeEventListener('keydown', onKey, true);
      },
    };
    button.addClass('is-active');
    button.setAttr('aria-expanded', 'true');
    button.show();
    panel.focus({ preventScroll: true });
  }

  // Obsidian removes them one by one, from the menu of each.
  addRemoveAll(view, panel) {
    const editor = view.metadataEditor;
    if (!['removeProperties', 'serialize', 'synchronize'].every((name) => typeof editor[name] === 'function') || !Array.isArray(editor.rendered)
      || typeof editor.owner?.saveFrontmatter !== 'function') return null;
    const el = panel.createDiv({ cls: 'text-icon-button litegral-properties-remove', attr: { role: 'button', tabindex: '0' } });
    setIcon(el.createSpan('text-button-icon'), 'trash-2');
    el.createSpan({ cls: 'text-button-label', text: 'Remove all' });
    const remove = () => {
      const { file } = view;
      panel.ownerDocument.activeElement?.blur?.(); // saves what was being typed, so Undo has it too
      const before = editor.serialize();
      editor.removeProperties([...editor.rendered], false);
      this.close(true);
      const notice = new Notice('', 8000);
      notice.messageEl.createSpan({ text: 'Properties removed' });
      notice.messageEl.createEl('button', { cls: 'litegral-notice-undo', text: 'Undo' }).addEventListener('click', () => {
        // Another note is open there now, it was locked, or it has got new ones.
        if (view.file !== file || !view.containerEl.isConnected || !this.isUsable(view) || editor.properties?.length) {
          new Notice('Open the note and press undo there');
          return;
        }
        editor.synchronize(before);
        editor.owner.saveFrontmatter(before);
      });
    };
    el.addEventListener('click', remove);
    el.addEventListener('keydown', (evt) => {
      if (evt.key !== 'Enter' && evt.key !== ' ') return;
      evt.preventDefault();
      remove();
    });
    el.toggle(!!editor.properties?.length);
    return el;
  }

  close(giveFocusBack = false) {
    const { opened } = this;
    if (!opened) return;
    const { view, panel, stop } = opened;
    this.opened = null;
    stop();
    const { activeElement } = panel.ownerDocument;
    if (panel.contains(activeElement)) activeElement.blur(); // saves what was being typed
    const { containerEl } = view.metadataEditor;
    if (panel.contains(containerEl)) view.inlineTitleEl.after(containerEl);
    panel.remove();
    const button = this.views.get(view)?.button;
    button?.removeClass('is-active');
    button?.setAttr('aria-expanded', 'false');
    if (this.views.has(view)) this.mark(view);
    if (giveFocusBack && view.containerEl.isConnected) view.leaf.setEphemeralState({ focus: true });
  }
}
