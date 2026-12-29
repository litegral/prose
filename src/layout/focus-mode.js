import { Component } from 'obsidian';
import { EditorView } from '@codemirror/view';

const FOCUS = 'litegral-focus'; // body class
const FOCUS_MOUSE_SLACK = 4; // px, so a nudged desk does not end it

// Feature: with both sidebars closed, typing in a note fades out everything around it; moving the mouse brings
// it back. Nothing changes its size, so the text never moves. With a sidebar open, the window stays as it is.
export class FocusMode extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.workspace = plugin.app.workspace;
    this.on = false;
    this.moved = 0;
    this.start = null;
    this.timer = null;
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
