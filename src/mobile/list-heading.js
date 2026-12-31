import { Component, Menu, setIcon } from 'obsidian';
import { LIST_HEADING, TAG_FILTER } from '../events.js';
import { NOTE_ORDERS } from '../note-list/note-orders.js';
import { ListSheet } from './list-sheet.js';

// The top of the note list on mobile: its name, which opens the lists and tags, then search and a menu. On a phone there
// is also a round button for a new note, where the thumb is.
export class ListHeading extends Component {
  constructor(plugin, view) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
    this.view = view;
  }

  onload() {
    const { contentEl, containerEl } = this.view;
    const bar = createDiv('litegral-home-bar');
    contentEl.prepend(bar);
    this.titleEl = bar.createEl('button', { cls: 'litegral-home-title', attr: { 'aria-haspopup': 'dialog' } });
    this.nameEl = this.titleEl.createSpan('litegral-home-name');
    setIcon(this.titleEl.createSpan('litegral-home-arrow'), 'chevron-down');
    this.titleEl.addEventListener('click', () => new ListSheet(this.plugin).open());
    const add = (parent, icon, label, action) => {
      const button = parent.createEl('button', { cls: 'clickable-icon litegral-home-button', attr: { 'aria-label': label } });
      setIcon(button, icon);
      button.addEventListener('click', action);
      return button;
    };
    const search = this.searchCommand();
    if (search) add(bar, 'search', 'Search', () => this.app.commands.executeCommandById(search));
    const more = add(bar, 'ellipsis', 'More', () => this.showMenu(more));
    more.setAttr('aria-haspopup', 'menu');
    const pen = add(containerEl, 'square-pen', 'New note', () => this.plugin.phone.newNote());
    pen.addClass('litegral-home-new');
    pen.addEventListener('contextmenu', (evt) => { // a long press: everything else that can be created
      evt.preventDefault();
      this.plugin.showNewMenu(pen);
    });
    this.registerDomEvent(contentEl, 'scroll', () => bar.toggleClass('is-stuck', contentEl.scrollTop > 4), { passive: true });
    for (const name of [TAG_FILTER, LIST_HEADING]) this.registerEvent(this.app.workspace.on(name, () => this.update()));
    this.update();
    this.register(() => {
      bar.remove();
      pen.remove();
    });
  }

  searchCommand() {
    const { commands } = this.app.commands;
    return ['global-search:open', 'switcher:open'].find((id) => commands[id]);
  }

  update() {
    const { tags, current } = this.plugin.tagList;
    const list = this.plugin.tagList.currentList();
    const tag = list ? null : tags.get(current)?.split('/').pop();
    const name = list?.[0] ?? tag ?? 'Notes';
    const [first, ...rest] = name;
    this.nameEl.setText(tag && !this.plugin.isOn('capitalTags') ? name : first.toLocaleUpperCase() + rest.join(''));
  }

  // What Obsidian's bottom bar and sidebar hold on a phone has to stay within reach.
  showMenu(button) {
    const { app, plugin } = this;
    const menu = new Menu();
    const add = (section, title, icon, action) => menu.addItem((item) => item.setSection(section).setTitle(title).setIcon(icon).onClick(action));
    for (const [key, [label, icon]] of Object.entries(NOTE_ORDERS)) {
      menu.addItem((item) => item.setSection('order').setTitle(label).setIcon(icon).setChecked(plugin.noteOrder === key).onClick(() => plugin.setNoteOrder(key)));
    }
    if (plugin.phone.isHome()) {
      for (const leaf of plugin.phone.otherPanels()) add('panels', leaf.getDisplayText(), leaf.getIcon(), () => plugin.phone.showPanel(leaf));
      const tabs = app.workspace.getRootLeafCount?.() ?? 0;
      if (tabs > 1 && app.mobileTabSwitcher?.show) add('app', `Open tabs (${tabs})`, 'copy', () => app.mobileTabSwitcher.show());
      for (const [title, icon, id] of [['Commands', 'terminal', 'command-palette:open'], ['Switch vault', 'vault', 'app:open-vault'], ['Settings', 'settings', 'app:open-settings']]) {
        if (app.commands.commands[id]) add('app', title, icon, () => app.commands.executeCommandById(id));
      }
    }
    plugin.showMenuUnder(menu, button);
  }
}
