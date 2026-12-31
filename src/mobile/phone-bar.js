import { Component, Platform } from 'obsidian';

// What people reach for while writing. Obsidian leaves out the ones it does not have. "Aa" holds bold, italic and the rest.
const BUTTONS = [
  'editor:set-heading', 'editor:toggle-checklist-status', 'editor:toggle-bullet-list', 'editor:attach-file', 'editor:insert-tag',
  'editor:formatting-keyboard', 'editor:undo',
];

// Feature: a short bar above the keyboard of a phone. Someone who has chosen their own buttons keeps those.
export class PhoneBar extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
  }

  onload() {
    if (!Platform.isPhone) return;
    // The app has a bar with keys of its own; elsewhere Obsidian shows the older list of commands.
    for (const key of ['mobileToolbarButtons', 'mobileToolbarCommands']) {
      if (!Object.hasOwn(this.app.vault.config ?? {}, key)) this.plugin.overrideConfig(this, key, BUTTONS);
    }
    const recompile = () => this.app.mobileToolbar?.requestCompileToolbar?.();
    recompile();
    this.register(recompile);
  }
}
