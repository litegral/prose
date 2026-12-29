import { Component } from 'obsidian';

const NEAR_TOP = 'litegral-near-top'; // body class
const TOP_ZONE = 80; // the tab bar plus the row above the note, in px
const TOP_ZONE_SLACK = 24; // once shown, the zone is a little taller, so its edge does not flicker
const TOP_HIDE_DELAY = 300;

// Feature: marks the body while the cursor is near the top of the window, so the buttons there
// can appear together. CSS :hover cannot do this: the empty part of the tab bar drags the window,
// and the system sends no mouse events there. That part is covered by asking for the cursor position.
export class TopHover extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.workspace = plugin.app.workspace;
    this.shown = false;
    this.hideTimer = null;
    this.pollTimer = null;
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    // Capture, so nothing on the page can keep these from arriving.
    this.registerDomEvent(document, 'mousemove', (evt) => {
      this.stopPolling();
      this.setNear(this.inZone(evt.clientY));
    }, { capture: true, passive: true });
    this.registerDomEvent(document.documentElement, 'mouseleave', () => this.poll());
    this.registerDomEvent(window, 'blur', () => {
      this.stopPolling();
      this.setNear(false);
    });
    this.register(() => {
      this.stopPolling();
      window.clearTimeout(this.hideTimer);
      document.body.removeClass(NEAR_TOP);
    });
  }

  inZone(y) {
    const top = this.workspace.containerEl.getBoundingClientRect().top;
    return y <= top + TOP_ZONE + (this.shown ? TOP_ZONE_SLACK : 0);
  }

  setNear(near) {
    if (near) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
      if (this.shown) return;
      this.shown = true;
      document.body.addClass(NEAR_TOP);
    } else if (this.shown) {
      this.hideTimer ??= window.setTimeout(() => {
        this.hideTimer = null;
        this.shown = false;
        document.body.removeClass(NEAR_TOP);
      }, TOP_HIDE_DELAY);
    }
  }

  // The mouse left the page: either onto the drag area, or out of the window.
  poll() {
    this.stopPolling();
    const y = this.cursorY();
    this.setNear(y !== null && this.inZone(y));
    if (y !== null) this.pollTimer = window.setTimeout(() => this.poll(), 120);
  }

  stopPolling() {
    window.clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  // Height of the cursor within the page, or null if it is outside the window.
  cursorY() { return this.plugin.pageCursor()?.y ?? null; }
}
