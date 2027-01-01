import { Keymap, Menu, Notice, Plugin, setIcon } from 'obsidian';
import { Bases } from './bases/bases.js';
import { Outline } from './editor/outline.js';
import { Properties } from './editor/properties.js';
import { QuietHeadings } from './editor/quiet-headings.js';
import { RestingNotes } from './editor/resting-notes.js';
import { SlashMenu } from './editor/slash-menu.js';
import { WritingHints } from './editor/writing-hints.js';
import { LIST_HEADING, NOTE_ORDER, PINS } from './events.js';
import { BlankNotes } from './features/blank-notes.js';
import { TitleSync } from './features/title-sync.js';
import { FocusMode } from './layout/focus-mode.js';
import { HistoryButtons } from './layout/history-buttons.js';
import { Panes } from './layout/panes.js';
import { Ribbon } from './layout/ribbon.js';
import { SidebarColors } from './layout/sidebar-colors.js';
import { SidebarHeader } from './layout/sidebar-header.js';
import { StatusCorner } from './layout/status-corner.js';
import { TopHover } from './layout/top-hover.js';
import { Media } from './media/media.js';
import { PhoneBar } from './mobile/phone-bar.js';
import { PhoneLayout } from './mobile/phone-layout.js';
import { NOTE_ORDERS } from './note-list/note-orders.js';
import { NOTES_VIEW, NotesPanel } from './note-list/notes-view.js';
import { Pins } from './note-list/pins.js';
import { PrivateNotes } from './private-notes/private-notes.js';
import { OFF_AT_FIRST, OPTION_LIST, isUsable, optionClass } from './settings/options.js';
import { createSettingTab } from './settings/settings-tab.js';
import { TagIcons } from './tags/tag-icons.js';
import { PRIVATE, TagList } from './tags/tag-list.js';
import { Templates } from './templates/templates.js';

// Each feature is a Component; add new ones here, and to OPTIONS.
export default class ProsePlugin extends Plugin {
  async onload() {
    const data = await this.loadData();
    this.options = { ...data?.options }; // key -> false when turned off
    this.lockMinutes = data?.lockMinutes;
    this.hiddenBases = Array.isArray(data?.hiddenBases) ? data.hiddenBases : [];
    this.noteOrder = Object.hasOwn(NOTE_ORDERS, data?.noteOrder ?? '') ? data.noteOrder : 'created';
    // Some use each other, so all exist before any starts.
    this.blankNotes = new BlankNotes(this);
    this.tagList = new TagList(this);
    this.bases = new Bases(this);
    this.tagIcons = new TagIcons(this);
    this.notesPanel = new NotesPanel(this);
    this.pins = new Pins(this, data?.pinned);
    this.privateNotes = new PrivateNotes(this);
    this.outline = new Outline(this);
    this.restingNotes = new RestingNotes(this);
    this.media = new Media(this);
    this.templates = new Templates(this);
    this.titleSync = new TitleSync(this);
    this.phone = new PhoneLayout(this);
    this.features = [
      ['privateNotes', this.privateNotes],
      ['blankNotes', this.blankNotes],
      ['titles', this.titleSync],
      ['tagIcons', this.tagIcons],
      [null, this.tagList], // always: the icons need to know the tags. The option only hides it.
      ['smartLists', this.bases],
      [null, this.pins],
      [null, this.notesPanel],
      [null, new SidebarColors(this)],
      ['panes', new Panes(this)],
      ['panes', new SidebarHeader(this)],
      ['hideRibbon', new Ribbon(this)], // after the header, which places the sidebar button
      ['media', this.media],
      ['templates', this.templates],
      ['compactTop', new HistoryButtons(this)],
      ['quietStatus', new StatusCorner(this)],
      ['nearTop', new TopHover(this)],
      ['focusMode', new FocusMode(this)],
      ['outline', this.outline],
      ['quietProperties', new Properties(this)],
      ['quietHeadings', new QuietHeadings(this)],
      ['restingNotes', this.restingNotes],
      ['writingHints', new WritingHints(this)],
      ['phoneLayout', this.phone], // last: it arranges what the others add
      ['phoneBar', new PhoneBar(this)],
    ];
    this.running = new Set();
    this.applyOptions();
    this.register(() => {
      for (const [key] of OPTION_LIST) document.body.removeClass(optionClass(key));
      this.setLowercase(false);
    });
    this.registerEditorSuggest(new SlashMenu(this));
    this.addSettingTab(createSettingTab(this));
    this.addCommand({
      id: 'lock-private-notes',
      name: 'Lock all private notes',
      checkCallback: (checking) => {
        if (!this.privateNotes.keys.size) return false;
        if (!checking) this.privateNotes.lockAll();
        return true;
      },
    });
    this.addCommand({
      id: 'new-private-note',
      name: 'New private note',
      checkCallback: (checking) => {
        if (!this.isOn('privateNotes')) return false;
        if (!checking) this.create(() => this.privateNotes.createNote());
        return true;
      },
    });
    // What a locked note looks like when another note embeds it.
    this.registerMarkdownCodeBlockProcessor('prose-lock', (source, el) => {
      const row = el.createDiv('litegral-lock-embed');
      setIcon(row, 'lock');
      row.createSpan({ text: 'Locked note' });
    });
  }

  // Sync changed the saved settings. Pins show at once; the rest waits for the next start, as before.
  async onExternalSettingsChange() {
    this.pins.read((await this.loadData())?.pinned);
    this.app.workspace.trigger(PINS);
  }

  isOn(key) {
    const needs = OPTION_LIST.find(([other]) => other === key)[3];
    return (this.options[key] ?? !OFF_AT_FIRST.has(key)) && (!needs || !isUsable(needs) || this.isOn(needs));
  }

  // The cursor's real position within the page, or null if it is outside the window.
  pageCursor() {
    try {
      const { x, y } = window.electron.remote.screen.getCursorScreenPoint();
      const area = window.electronWindow.getContentBounds();
      if (x < area.x || x >= area.x + area.width || y < area.y || y >= area.y + area.height) return null;
      const scale = window.innerWidth / area.width; // allows for Obsidian's zoom level
      return { x: (x - area.x) * scale, y: (y - area.y) * scale };
    } catch {
      return null;
    }
  }

  async create(action) {
    try {
      await action();
    } catch (err) {
      console.error('Prose: could not create', err);
      new Notice(`That did not work: ${err.message}`);
    }
  }

  newNote(evt) {
    if (this.tagList.current === PRIVATE && this.isOn('privateNotes')) return this.create(() => this.privateNotes.createNote());
    return this.create(() => this.app.fileManager.createAndOpenMarkdownFile('', Keymap.isModEvent(evt)));
  }

  // What can be created: a core plugin that is turned off has no command, so it is left out.
  showNewMenu(button) {
    const menu = new Menu();
    const add = (title, icon, action) => menu.addItem((item) => item.setTitle(title).setIcon(icon).onClick(action));
    add('Note', 'square-pen', (evt) => this.newNote(evt));
    if (this.isOn('privateNotes')) add('Private note', 'lock', () => this.create(() => this.privateNotes.createNote()));
    if (this.isOn('templates')) add('From template', 'layout-template', () => this.templates.choose());
    const { commands } = this.app;
    const others = [['Canvas', 'layout-dashboard', 'canvas:new-file'], ['Base', 'layout-list', 'bases:new-file'], ['Daily note', 'calendar-days', 'daily-notes']]
      .filter(([, , id]) => commands.commands[id]);
    if (others.length) menu.addSeparator();
    for (const [title, icon, id] of others) add(title, icon, () => commands.executeCommandById(id));
    this.showMenuUnder(menu, button);
  }

  // Opens under a button, which is marked is-open meanwhile.
  showMenuUnder(menu, button) {
    button.addClass('is-open');
    menu.onHide(() => button.removeClass('is-open'));
    const { left, bottom } = button.getBoundingClientRect();
    menu.showAtPosition({ x: left, y: bottom + 4 }, button.ownerDocument);
  }

  showOrderMenu(button) {
    const menu = new Menu();
    for (const [key, [label, icon]] of Object.entries(NOTE_ORDERS)) {
      menu.addItem((item) => item.setTitle(label).setIcon(icon)
        .setChecked(this.noteOrder === key)
        .onClick(() => this.setNoteOrder(key)));
    }
    this.showMenuUnder(menu, button);
  }

  async setNoteOrder(order) {
    this.noteOrder = order;
    this.app.workspace.trigger(NOTE_ORDER);
    await this.updateData({ noteOrder: order });
  }

  // Answers for one of Obsidian's own settings while a feature is on. What the user chose stays saved, untouched.
  overrideConfig(feature, key, value) {
    const { vault } = this.app;
    if (typeof vault.getConfig !== 'function') return false;
    this.overrides ??= new Map();
    if (!this.overrides.size) {
      const isOwn = Object.hasOwn(vault, 'getConfig'); // another plugin may have done the same
      const original = vault.getConfig;
      const { overrides } = this;
      this.patchedConfig = function (name) {
        return overrides.has(name) ? structuredClone(overrides.get(name)) : original.call(this, name);
      };
      this.restoreConfig = () => {
        if (vault.getConfig !== this.patchedConfig) return; // it only passes everything on now
        if (isOwn) vault.getConfig = original;
        else delete vault.getConfig;
      };
      vault.getConfig = this.patchedConfig;
    }
    this.overrides.set(key, value);
    vault.trigger('config-changed', key);
    feature.register(() => {
      this.overrides.delete(key);
      if (!this.overrides.size) this.restoreConfig();
      vault.trigger('config-changed', key);
    });
    return true;
  }

  setOption(key, on) {
    return this.setOptions({ [key]: on });
  }

  async setOptions(changes) {
    Object.assign(this.options, changes);
    this.applyOptions();
    const { current } = this.tagList;
    if (current && !this.isOn(this.tagList.currentList() ? 'smartLists' : 'tagList')) this.tagList.select(null);
    if ('titles' in changes || 'firstLineAlways' in changes) {
      for (const { view } of this.app.workspace.getLeavesOfType(NOTES_VIEW)) view.forgetTitles?.();
      if (this.isOn('titles')) this.titleSync.markTitles();
    }
    this.refreshLists();
    await this.updateData({ options: this.options });
  }

  refreshLists() {
    this.tagList.update();
    for (const leaf of this.app.workspace.getLeavesOfType(NOTES_VIEW)) leaf.view.refresh?.();
    this.app.workspace.trigger(LIST_HEADING);
  }

  // The settings can open in a window of their own, so they are marked too.
  setLowercase(on) {
    for (const el of [document.body, this.app.setting?.modalEl]) el?.toggleClass('litegral-lowercase', on);
  }

  applyOptions() {
    this.setLowercase(this.isOn('lowercase'));
    for (const [key] of OPTION_LIST) document.body.toggleClass(optionClass(key), !this.isOn(key));
    for (const [key, feature] of this.features) {
      const on = !key || this.isOn(key);
      if (on === this.running.has(feature)) continue;
      if (on) {
        this.running.add(feature);
        this.addChild(feature);
      } else {
        this.running.delete(feature);
        this.removeChild(feature);
      }
    }
  }

  // Saves settings one change at a time, so two quick changes cannot undo each other.
  updateData(changes) {
    const save = async () => {
      const data = await this.loadData();
      await this.saveData({ ...data, ...(typeof changes === 'function' ? changes(data) : changes) });
    };
    this.saving = (this.saving ?? Promise.resolve()).catch(() => {}).then(save);
    return this.saving;
  }

  // An editor extension that goes away with its feature. Obsidian watches the list for changes.
  addEditorExtension(feature, extension) {
    const list = [extension];
    this.registerEditorExtension(list);
    feature.register(() => {
      list.length = 0;
      this.app.workspace.updateOptions();
    });
  }
}
