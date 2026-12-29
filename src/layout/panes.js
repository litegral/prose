import { Component } from 'obsidian';

const NAV_HIDDEN = 'litegral-nav-hidden'; // body class
const NAV_HIDDEN_KEY = 'litegral-style:nav-hidden'; // remembered per device
const LIST_WIDTH = 300;

// Feature: the left sidebar as two panes. The panel buttons are a navbar on the far left
// and the open panel is a list beside it. styles.css hangs the navbar outside the sidebar's own box,
// so Obsidian's sidebar width is the list's width, and resizing works as usual.
// The sidebar toggle steps through: navbar and list, list only, neither.
export class Panes extends Component {
  constructor(plugin) {
    super();
    this.app = plugin.app;
    this.workspace = plugin.app.workspace;
    this.patchedSplit = null;
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    const saved = this.app.loadLocalStorage(NAV_HIDDEN_KEY);
    this.setNavHidden(saved === 'yes');
    this.workspace.onLayoutReady(() => {
      // First run: the list needs less room than the old single column did.
      const split = this.workspace.leftSplit;
      if (saved === null && split.size > LIST_WIDTH) {
        split.setSize(LIST_WIDTH);
        this.workspace.requestSaveLayout();
      }
      this.patchToggle();
    });
    // Loading a saved workspace replaces the sidebar.
    this.registerEvent(this.workspace.on('layout-change', () => this.patchToggle()));
    this.register(() => {
      this.restoreToggle();
      document.body.removeClass(NAV_HIDDEN);
    });
  }

  setNavHidden(hidden) {
    document.body.toggleClass(NAV_HIDDEN, hidden);
    this.app.saveLocalStorage(NAV_HIDDEN_KEY, hidden ? 'yes' : 'no');
  }

  patchToggle() {
    const split = this.workspace.leftSplit;
    if (!split || split === this.patchedSplit) return;
    this.restoreToggle();
    this.patchedSplit = split;
    split.toggle = () => {
      if (split.collapsed) {
        this.setNavHidden(false);
        split.expand();
      } else if (!document.body.hasClass(NAV_HIDDEN)) {
        this.setNavHidden(true);
        this.workspace.requestResize();
      } else {
        split.collapse();
      }
    };
  }

  restoreToggle() {
    if (this.patchedSplit) delete this.patchedSplit.toggle; // uncovers Obsidian's own
    this.patchedSplit = null;
  }
}
