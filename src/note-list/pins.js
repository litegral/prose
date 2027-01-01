import { Component } from 'obsidian';
import { PINS } from '../events.js';
import { templateCheck } from '../notes.js';
import { OTHER_FILES } from './preview.js';

// Feature: pinned notes stay at the top of the list. Their paths are kept in the settings, so pinning never
// changes a note.
export class Pins extends Component {
  constructor(plugin, saved) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
    this.read(saved);
  }

  onload() {
    const { vault, workspace } = this.app;
    this.registerEvent(workspace.on('file-menu', (menu, file) => {
      if (!this.canPin(file)) return;
      const isPinned = this.has(file);
      menu.addItem((item) => item.setSection('action').setTitle(isPinned ? 'Unpin' : 'Pin to top')
        .setIcon(isPinned ? 'pin-off' : 'pin').onClick(() => this.toggle(file)));
    }));
    this.registerEvent(workspace.on('files-menu', (menu, selected) => {
      const files = selected.filter((file) => this.canPin(file));
      if (!files.length) return;
      const isPinned = files.every((file) => this.has(file));
      const paths = files.map(({ path }) => path);
      menu.addItem((item) => item.setSection('action').setTitle(isPinned ? 'Unpin' : 'Pin to top')
        .setIcon(isPinned ? 'pin-off' : 'pin').onClick(() => (isPinned ? this.change(paths, []) : this.change([], paths))));
    }));
    this.registerEvent(vault.on('rename', (file, oldPath) => {
      if (this.paths.has(oldPath)) this.change([oldPath], [file.path]);
    }));
    this.registerEvent(vault.on('delete', (file) => {
      if (this.paths.has(file.path)) this.change([file.path], []);
    }));
    this.plugin.addCommand({
      id: 'pin-note',
      name: 'Pin or unpin note',
      checkCallback: (checking) => {
        const file = workspace.getActiveFile();
        if (!this.canPin(file)) return false;
        if (!checking) this.toggle(file);
        return true;
      },
    });
  }

  // Also called when sync brings the settings of another device.
  read(saved) {
    this.paths = new Set(Array.isArray(saved) ? saved.filter((path) => typeof path === 'string') : []);
  }

  has(file) {
    return this.paths.has(file.path);
  }

  // Whatever the list can show.
  canPin(file) {
    return !!file && (file.extension === 'md' || Object.hasOwn(OTHER_FILES, file.extension ?? '')) && !templateCheck(this.app)(file);
  }

  toggle(file) {
    return this.has(file) ? this.change([file.path], []) : this.change([], [file.path]);
  }

  // Changes only these paths in the saved list, which another device may have changed meanwhile.
  change(remove, add) {
    const edit = (paths) => [...new Set([...paths.filter((path) => !remove.includes(path)), ...add])];
    this.paths = new Set(edit([...this.paths]));
    this.app.workspace.trigger(PINS);
    return this.plugin.updateData((data) => ({ pinned: edit(Array.isArray(data?.pinned) ? data.pinned : []) }));
  }
}
