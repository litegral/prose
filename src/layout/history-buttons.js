import { Component, Keymap, Menu, setIcon } from 'obsidian';

// Feature: one pair of back and forward buttons at the start of the tab bar, in place of the pair
// above every note. They act on the tab last used in the main area.
export class HistoryButtons extends Component {
  constructor(plugin) {
    super();
    this.app = plugin.app;
    this.workspace = plugin.app.workspace;
    this.watched = null; // { leaf, ref }
  }

  onload() {
    const { workspace } = this;
    if (document.body.hasClass('is-mobile')) return;
    this.el = createDiv('litegral-history');
    this.back = this.addButton('arrow-left', 'Go back', -1);
    this.forward = this.addButton('arrow-right', 'Go forward', 1);
    for (const name of ['layout-change', 'active-leaf-change', 'file-open']) {
      this.registerEvent(workspace.on(name, () => this.update()));
    }
    workspace.onLayoutReady(() => this.update());
    this.register(() => {
      this.unwatch();
      this.el.remove();
    });
  }

  leaf() {
    return this.workspace.getMostRecentLeaf(this.workspace.rootSplit);
  }

  addButton(icon, label, step) {
    const button = this.el.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': label } });
    setIcon(button, icon);
    const go = (evt) => this.go(step, evt);
    button.addEventListener('click', go);
    button.addEventListener('auxclick', (evt) => { if (evt.button === 1) go(evt); });
    button.addEventListener('contextmenu', (evt) => this.showList(step, evt));
    return button;
  }

  // Ctrl+click or middle-click keeps the current tab and goes back or forward in a new one.
  async go(steps, evt) {
    let leaf = this.leaf();
    if (!leaf || !this.entries(leaf, steps).length) return;
    const pane = Keymap.isModEvent(evt);
    if (pane) leaf = await this.workspace.duplicateLeaf(leaf, pane);
    await leaf.history.go(steps);
  }

  entries(leaf, step) {
    return (step < 0 ? leaf?.history?.backHistory : leaf?.history?.forwardHistory) ?? [];
  }

  // Right-click lists the pages, nearest first.
  showList(step, evt) {
    evt.preventDefault();
    const entries = [...this.entries(this.leaf(), step)].reverse();
    if (!entries.length) return;
    const menu = new Menu();
    entries.forEach(({ title }, i) => {
      menu.addItem((item) => item.setTitle(title || 'Untitled').onClick((e) => this.go(step * (i + 1), e)));
    });
    menu.showAtMouseEvent(evt);
  }

  update() {
    const bar = this.workspace.rootSplit?.containerEl
      .querySelector('.workspace-tabs.mod-top > .workspace-tab-header-container');
    if (bar && this.el.parentElement !== bar) bar.prepend(this.el);

    const leaf = this.leaf();
    if (leaf !== this.watched?.leaf) {
      this.unwatch();
      if (leaf) this.watched = { leaf, ref: leaf.on('history-change', () => this.update()) };
    }
    this.back.disabled = !this.entries(leaf, -1).length;
    this.forward.disabled = !this.entries(leaf, 1).length;
  }

  unwatch() {
    if (this.watched) this.watched.leaf.offref(this.watched.ref);
    this.watched = null;
  }
}
