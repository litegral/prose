import { Component, MarkdownView } from 'obsidian';
import { EditorView } from '@codemirror/view';

const FOCUS = 'litegral-focus'; // body class
const FOCUS_MOUSE_SLACK = 4; // px, so a nudged desk does not end it

// Feature: with both sidebars closed, typing in a note fades out everything around it; moving the mouse brings
// it back. Nothing changes its size, so the text never moves. With a sidebar open, the window stays as it is.
// The command closes the sidebars and starts it at once. Used again, it opens the ones it closed.
export class FocusMode extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.workspace = plugin.app.workspace;
    this.on = false;
    this.moved = 0;
    this.start = null;
    this.timer = null;
    this.closed = []; // the sidebars the command closed
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    this.plugin.addEditorExtension(this, EditorView.updateListener.of((update) => {
      if (update.docChanged && this.isTyping(update)) this.enter();
    }));
    this.registerDomEvent(document, 'mousemove', (evt) => {
      if (!this.on) return;
      this.moved += Math.abs(evt.movementX) + Math.abs(evt.movementY);
      if (this.moved > FOCUS_MOUSE_SLACK) this.exit();
    }, { capture: true, passive: true });
    // Moving by keyboard to anything but text in a note.
    this.registerDomEvent(document, 'focusin', (evt) => {
      if (evt.target.closest?.('.workspace') && !evt.target.closest('.cm-editor')) this.exit();
    });
    this.registerDomEvent(window, 'blur', () => this.exit());
    for (const name of ['active-leaf-change', 'file-open']) {
      this.registerEvent(this.workspace.on(name, () => this.exit()));
    }
    for (const name of ['layout-change', 'resize']) { // a sidebar may have opened
      this.registerEvent(this.workspace.on(name, () => { if (!this.isAlone()) this.exit(); }));
    }
    this.register(() => this.exit());
    const command = this.plugin.addCommand({
      id: 'focus-mode',
      name: 'Focus mode',
      checkCallback: (checking) => {
        const view = this.workspace.getActiveViewOfType(MarkdownView) ?? this.workspace.getMostRecentLeaf()?.view;
        if (!(view instanceof MarkdownView)) return false;
        if (!checking) this.toggle(view);
        return true;
      },
    });
    this.register(() => this.plugin.removeCommand?.(command.id.replace(`${this.plugin.manifest.id}:`, '')));
  }

  toggle(view) {
    const closed = this.closed.filter((split) => split.collapsed); // the user may have opened one since
    this.closed = [];
    if (this.isAlone() && (this.on || closed.length)) {
      this.exit();
      for (const split of closed) split.expand();
      return;
    }
    const { leftSplit, rightSplit } = this.workspace;
    this.closed = [leftSplit, rightSplit].filter((split) => split && !split.collapsed);
    if (!view.containerEl.contains(document.activeElement)) this.workspace.setActiveLeaf(view.leaf, { focus: true });
    for (const split of this.closed) split.collapse();
    this.enter();
  }

  isAlone() {
    const { leftSplit, rightSplit } = this.workspace;
    return [leftSplit, rightSplit].every((split) => !split || split.collapsed);
  }

  isTyping({ view, transactions }) {
    return view.hasFocus && view.dom.ownerDocument === document && !!view.dom.closest('.mod-root')
      && transactions.some((tr) => (tr.isUserEvent('input') || tr.isUserEvent('delete'))
        && !tr.isUserEvent('input.paste') && !tr.isUserEvent('input.drop'));
  }

  enter() {
    if (this.on || !this.isAlone()) return;
    this.on = true;
    this.moved = 0;
    this.start = this.cursor();
    document.body.addClass(FOCUS);
    // The empty part of the tab bar drags the window and sends no mouse events, so also ask for the position.
    if (this.start) {
      this.timer = window.setInterval(() => {
        const now = this.cursor();
        if (now && Math.abs(now.x - this.start.x) + Math.abs(now.y - this.start.y) > FOCUS_MOUSE_SLACK) this.exit();
      }, 200);
    }
  }

  exit() {
    if (!this.on) return;
    this.on = false;
    window.clearInterval(this.timer);
    document.body.removeClass(FOCUS);
  }

  cursor() {
    try {
      return window.electron.remote.screen.getCursorScreenPoint();
    } catch {
      return null;
    }
  }
}
