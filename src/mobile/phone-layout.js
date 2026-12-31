import { Component, MarkdownView, Platform, setIcon } from 'obsidian';
import { NOTES_VIEW } from '../note-list/notes-view.js';

const CLASS = 'litegral-phone'; // body class while this is on
const SLIDE = 450; // ms: a little longer than the list takes to slide in

// Feature: on a phone, the note list is where everything starts. It is Obsidian's left sidebar, which already fills the
// screen and follows a finger, so swiping right in a note goes back to the list, and a note opens over it. Obsidian's bar
// at the bottom goes: what it holds is in the menu of the list.
export class PhoneLayout extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
    this.workspace = plugin.app.workspace;
    this.drawer = null;
    this.starts = new WeakMap(); // leaf -> how many pages back the list is
    this.deleted = 0;
  }

  onload() {
    this.drawer = null;
    if (!Platform.isPhone) return;
    // The app can draw its buttons outside the page, where they would cover the list. Obsidian has a setting for that.
    this.plugin.overrideConfig(this, 'mobileNativeInterface', false);
    let isOn = true;
    this.register(() => { isOn = false; });
    this.workspace.onLayoutReady(async () => {
      if (!isOn) return;
      const drawer = this.workspace.leftSplit;
      if (!drawer?.containerEl?.hasClass('workspace-drawer') || typeof drawer.expand !== 'function' || typeof drawer.onCollapse !== 'function') return;
      if (!this.notesLeaf(drawer)) await this.plugin.notesPanel.show();
      if (!isOn || !this.notesLeaf(drawer)) return; // the panel was moved to the other side
      this.drawer = drawer;
      this.start();
    });
  }

  start() {
    const { drawer, workspace } = this;
    document.body.addClass(CLASS);
    this.patchDrawer();
    this.patchBack();
    this.addPanelBar();
    this.views = new Map(); // view -> its back button
    const update = () => this.update();
    for (const name of ['layout-change', 'active-leaf-change']) this.registerEvent(workspace.on(name, update));
    this.registerEvent(this.app.vault.on('delete', () => { this.deleted = Date.now(); }));
    // From search, another panel, a widget or a link in another app. Deleting a note also shows another one: stay then.
    this.registerEvent(workspace.on('file-open', (file) => {
      if (file && this.isHome() && this.isStarted && !this.isOpening && Date.now() - this.deleted > 1000) this.leave();
    }));
    // The name of a note is its first line. It shows at the top once that has gone out of sight.
    this.registerDomEvent(document, 'scroll', ({ target }) => {
      if (!(target instanceof HTMLElement) || !target.matches('.cm-scroller, .markdown-preview-view')) return;
      target.closest('.mod-root .workspace-leaf-content[data-type="markdown"]')?.toggleClass('litegral-is-scrolled', target.scrollTop > 56);
    }, { capture: true, passive: true });
    this.register(() => {
      for (const [view, button] of this.views) {
        button.remove();
        view.containerEl.removeClass('litegral-is-scrolled');
      }
      this.views.clear();
      document.body.removeClass(CLASS);
      drawer.containerEl.removeAttribute('data-ignore-swipe');
      drawer.containerEl.removeClass('litegral-on-notes');
      this.drawer = null;
      if (this.isMainEmpty() && !drawer.collapsed) drawer.collapse();
    });
    this.goHome();
    this.update();
    window.setTimeout(() => { this.isStarted = true; }, 0);
  }

  notesLeaf(drawer = this.drawer) {
    return drawer?.children?.find((leaf) => leaf.getViewState().type === NOTES_VIEW) ?? null;
  }

  // On a foldable that is open, the sidebar stands beside the note, as Obsidian does it.
  isBeside() {
    return !!this.drawer?.sitsBesideNote;
  }

  isHome() {
    return !!this.drawer && !this.drawer.collapsed && !this.isBeside();
  }

  isOnNotes() {
    const { drawer } = this;
    return !!drawer && drawer.children[drawer.currentTab] === this.notesLeaf();
  }

  mainLeaf() {
    return this.workspace.getMostRecentLeaf(this.workspace.rootSplit);
  }

  isMainEmpty() {
    const type = this.mainLeaf()?.getViewState().type;
    return !type || type === 'empty';
  }

  otherPanels() {
    const notes = this.notesLeaf();
    return (this.drawer?.children ?? []).filter((leaf) => leaf !== notes && leaf.getViewState().type !== 'tag'); // the sheet has the tags
  }

  showPanel(leaf) {
    const i = this.drawer?.children.indexOf(leaf) ?? -1;
    if (i >= 0) this.drawer.selectTabIndex(i);
  }

  showNotes() {
    const leaf = this.notesLeaf();
    if (leaf && !this.isOnNotes()) this.showPanel(leaf);
  }

  goHome() {
    if (!this.drawer || this.isBeside()) return;
    this.showNotes();
    if (this.drawer.collapsed) this.drawer.expand();
  }

  // Remembers where this visit began, so going back ends at the list.
  leave() {
    const leaf = this.mainLeaf();
    if (leaf) this.starts.set(leaf, leaf.history?.backHistory?.length ?? 0);
    this.drawer?.collapse();
  }

  // The note is there before the list moves, so nothing flashes.
  async open(file) {
    if (this.isOpening) return; // a second tap, or a second finger
    this.isOpening = true;
    try {
      await this.workspace.getLeaf(false).openFile(file, { active: true });
      this.leave();
    } finally {
      this.isOpening = false;
    }
  }

  async newNote() {
    if (!this.isHome()) return this.plugin.newNote();
    if (this.isOpening) return;
    this.isOpening = true;
    try {
      await this.plugin.newNote();
      if (this.isMainEmpty()) return; // it did not work, or no password was given
      this.leave();
      // Closing the sidebar takes the keyboard away.
      const view = this.workspace.getActiveViewOfType(MarkdownView);
      if (view?.getMode() === 'source') view.editor.focus();
    } finally {
      this.isOpening = false;
    }
  }

  // One step: to the page before, or to the list if this is where the visit began.
  back() {
    const leaf = this.mainLeaf();
    const { history } = leaf ?? {};
    const pages = history?.backHistory?.length ?? 0;
    if (pages > (this.starts.get(leaf) ?? pages) && typeof history.back === 'function') history.back();
    else this.goHome();
  }

  update() {
    if (!this.drawer) return;
    const views = new Set();
    this.workspace.iterateRootLeaves(({ view }) => { if (view.headerEl) views.add(view); });
    for (const [view, button] of this.views) {
      if (views.has(view)) continue;
      button.remove();
      this.views.delete(view);
    }
    for (const view of views) if (!this.views.has(view)) this.addBackButton(view);
    const isEmpty = this.isMainEmpty();
    // With no note behind the list there is nothing to swipe to, and an empty page is never shown.
    this.drawer.containerEl.toggleAttribute('data-ignore-swipe', isEmpty);
    if (isEmpty && this.drawer.collapsed && this.workspace.rightSplit?.collapsed !== false && !this.isOpening) this.goHome();
    this.markPanel();
  }

  addBackButton(view) {
    const place = view.headerEl.querySelector('.view-header-left');
    if (!place) return;
    const button = createEl('button', { cls: 'clickable-icon view-action mod-raised litegral-back', attr: { 'aria-label': 'Back' } });
    setIcon(button, 'chevron-left');
    button.addEventListener('click', () => this.back());
    place.prepend(button);
    this.views.set(view, button);
  }

  patchDrawer() {
    const { drawer } = this;
    const after = (name, action) => {
      const original = drawer[name];
      const patched = function (...args) {
        const result = original.apply(this, args);
        action();
        return result;
      };
      drawer[name] = patched;
      this.register(() => { if (drawer[name] === patched) delete drawer[name]; });
    };
    after('onExpand', () => this.onHome());
    after('onCollapse', () => {
      this.finishBlank?.(false);
      this.finishBlank = null;
      window.clearTimeout(this.timer);
      window.setTimeout(() => this.update(), 0);
    });
    after('recomputeChildrenDimensions', () => this.markPanel());
  }

  // A new note without a word in it is gone as soon as the list comes back.
  onHome() {
    window.clearTimeout(this.timer);
    this.finishBlank?.(false);
    const file = this.isBeside() ? null : this.mainLeaf()?.view?.file;
    this.finishBlank = (file && this.plugin.isOn('blankNotes') && this.plugin.blankNotes.leaveFor(file)) || null;
    if (!this.finishBlank) return;
    this.timer = window.setTimeout(() => {
      this.finishBlank?.(this.isHome());
      this.finishBlank = null;
    }, SLIDE);
  }

  // The other panels, such as search and files, have the same way back.
  addPanelBar() {
    this.panelBar = createDiv('litegral-panel-bar');
    const button = this.panelBar.createEl('button', { cls: 'clickable-icon mod-raised litegral-back', attr: { 'aria-label': 'Back' } });
    setIcon(button, 'chevron-left');
    button.addEventListener('click', () => this.showNotes());
    this.panelTitle = this.panelBar.createDiv('litegral-panel-title');
    this.register(() => this.panelBar.remove());
  }

  markPanel() {
    const { drawer, panelBar } = this;
    if (!drawer || !panelBar) return;
    drawer.containerEl.toggleClass('litegral-on-notes', this.isOnNotes());
    this.panelTitle.setText(drawer.children[drawer.currentTab]?.getDisplayText() ?? '');
    if (drawer.innerEl.firstElementChild !== panelBar) drawer.innerEl.prepend(panelBar); // Obsidian takes out what it does not know
  }

  // The back button or gesture of Android asks this first. On the list it leaves the app, as other apps do.
  patchBack(feature = this) {
    const { workspace } = this;
    const original = workspace.collapseOpenDrawer;
    if (typeof original !== 'function') return;
    const patched = function (...args) {
      const { drawer, plugin } = feature;
      if (!drawer || feature.isBeside() || this.rightSplit?.collapsed === false) return original.apply(this, args);
      const isKey = window.event?.type === 'keydown'; // Escape on a keyboard asks it too
      if (!feature.isHome()) {
        if (isKey) return original.apply(this, args);
        feature.back();
      } else if (!feature.isOnNotes()) feature.showNotes();
      else if (plugin.tagList.current) plugin.tagList.select(null);
      else if (!isKey) window.Capacitor?.Plugins?.App?.minimizeApp?.();
      return true;
    };
    workspace.collapseOpenDrawer = patched;
    this.register(() => { if (workspace.collapseOpenDrawer === patched) delete workspace.collapseOpenDrawer; });
  }
}
