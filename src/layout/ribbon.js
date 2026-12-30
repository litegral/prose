import { Component } from 'obsidian';

const SHOWN = 'show-ribbon'; // Obsidian's own body class
const SETTING = 'showRibbon'; // Obsidian's own setting

// Feature: hides the ribbon, the strip of buttons at the left edge. Obsidian's setting is left alone,
// so the ribbon is back when this is turned off. Showing it in Obsidian turns this off.
export class Ribbon extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    this.apply(false);
    this.app.workspace.onLayoutReady(() => { if (this._loaded) this.apply(false); });
    this.registerEvent(this.app.vault.on('config-changed', (name) => {
      if (name === SETTING && this.isWanted()) this.plugin.setOption('hideRibbon', false);
    }));
    this.register(() => this.apply(this.isWanted()));
  }

  isWanted() { return !!this.app.vault.getConfig?.(SETTING); }

  apply(shown) {
    if (document.body.hasClass(SHOWN) === shown) return;
    document.body.toggleClass(SHOWN, shown);
    this.app.workspace.updateFrameless?.(); // makes or takes the room for the sidebar button
    this.app.workspace.requestResize?.();
  }
}
