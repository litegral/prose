import { ButtonComponent, Notice, Platform, PluginSettingTab, SearchComponent, Setting, addIcon, setIcon } from 'obsidian';
import { OPTIONS, OPTION_LIST, isUsable } from './options.js';

const LINKS = [ // icon, label, address
  ['litegral-kofi', 'Support on Ko-fi', 'https://ko-fi.com/litegral'],
  ['message-circle', 'Questions and problems', 'https://github.com/litegral/prose/issues'],
];

// Ko-fi's logo, from Simple Icons (CC0). Obsidian's icons are 100 by 100, this one is 24 by 24.
const KOFI_ICON = '<path transform="scale(4.1667)" fill="currentColor" stroke="none" d="M11.351 2.715c-2.7 0-4.986.025-6.83.26C2.078 3.285 0 5.154 0 8.61c0 3.506.182 6.13 1.585 8.493 1.584 2.701 4.233 4.182 7.662 4.182h.83c4.209 0 6.494-2.234 7.637-4a9.5 9.5 0 0 0 1.091-2.338C21.792 14.688 24 12.22 24 9.208v-.415c0-3.247-2.13-5.507-5.792-5.87-1.558-.156-2.65-.208-6.857-.208m0 1.947c4.208 0 5.09.052 6.571.182 2.624.311 4.13 1.584 4.13 4v.39c0 2.156-1.792 3.844-3.87 3.844h-.935l-.156.649c-.208 1.013-.597 1.818-1.039 2.546-.909 1.428-2.545 3.064-5.922 3.064h-.805c-2.571 0-4.831-.883-6.078-3.195-1.09-2-1.298-4.155-1.298-7.506 0-2.181.857-3.402 3.012-3.714 1.533-.233 3.559-.26 6.39-.26m6.547 2.287c-.416 0-.65.234-.65.546v2.935c0 .311.234.545.65.545 1.324 0 2.051-.754 2.051-2s-.727-2.026-2.052-2.026m-10.39.182c-1.818 0-3.013 1.48-3.013 3.142 0 1.533.858 2.857 1.949 3.897.727.701 1.87 1.429 2.649 1.896a1.47 1.47 0 0 0 1.507 0c.78-.467 1.922-1.195 2.623-1.896 1.117-1.039 1.974-2.364 1.974-3.897 0-1.662-1.247-3.142-3.039-3.142-1.065 0-1.792.545-2.338 1.298-.493-.753-1.246-1.298-2.312-1.298"/>';

const GUIDE = [ // icon, title, text, and for mobile: true for the same text, or its own
  ['heading-1', 'Titles', 'The first line of a note is its title. When you edit it, the file is renamed to match once you leave that line. Notes you named yourself keep their name, unless they start with a main heading. Daily notes, templates, notes with properties and files like README always do, and a private note is named only by a heading.', true],
  ['heading', 'Heading levels', 'Type # and a space to start a heading. Click the small H1 beside it to change it, or press Backspace at its start to make it a paragraph.', 'Type # and a space to start a heading. Tap the small H1 beside it to change it.'],
  ['slash', 'Slash menu', 'Type / at the start of a line or after a space, then a word like todo or table. On a line with text, it changes that line. Press Escape to keep the /.', true],
  ['square-pen', 'New notes', 'Use the pen button or Ctrl+N. If you type nothing, the note disappears when you leave it. The arrow beside the button also creates private notes, canvases, bases and daily notes.', 'Tap the round button. If you type nothing, the note disappears when you go back. Hold the button for private notes, templates and more.'],
  ['layout-template', 'Templates', 'Right-click a note and choose Save as template. Then choose From template beside the new note button, or type / and the template\'s name in a note. {{date}} and {{title}} fill themselves in. Templates are not in the note list: open Media and click its heading to see and edit them.', 'Hold a note and tap Save as template. To use it, hold the round button and tap From template, or type / and its name in a note. {{date}} and {{title}} fill themselves in.'],
  ['panel-left', 'Sidebar', 'Each click on the sidebar button shows less: all panes, then the note list and editor, then only the editor.'],
  ['arrow-down-up', 'Sorting', 'Click the heading above the note list to sort by newest, recently edited or title.', 'Tap the three dots above the note list.'],
  ['hash', 'Tags', 'Type #tag anywhere in a note. Click a tag in the sidebar to see its notes, or Notes to see them all. A note you create there gets the tag. Write #work/clients to nest tags, and click the arrow to fold them. Right-click a tag to rename it in all notes.', 'Type #tag anywhere in a note. Tap the name above the note list to see your tags, and tap one for its notes. A note you create there gets the tag. Hold a tag to rename it in all notes.'],
  ['layout-list', 'Bases', 'Under Notes, Bases shows all your bases. A note made in a base is named by its file name: click the name at the top to change it. If a base fills your note list, right-click it and choose Hide its notes from the list. That works for bases with simple filters, such as a tag or a folder.', 'Tap the name above the note list, then Bases.'],
  ['square-check', 'To-do and Private', 'Under Notes, To-do shows the notes with unfinished tasks, and Private shows your private notes. Type - [ ] to start a task. Tasks inside a private note are not listed. Click the arrow on Notes to fold them.', 'Tap the name above the note list. To-do shows the notes with unfinished tasks, and Private shows your private notes.'],
  ['images', 'Media', 'Click the pictures beside the vault name to see every file in your vault. Search by file name, or by the note a file is in. Drag one out to drop it into your note, or drop files from other apps on the button to add them. Click the heading for one kind of file, or for files that are not in any note.'],
  ['table-of-contents', 'Headings', 'Point at the small bars at the right edge of a note to see its headings, and click one to go there.'],
  ['info', 'Properties', 'Click the i in the corner of a note to see and edit its properties. To add the first one, type --- at the very start of the note, or press Ctrl+;.', 'Tap the i at the top of a note to see and edit its properties.'],
  ['smile-plus', 'Tag icons', 'Right-click a tag in the sidebar to change its icon.', 'Hold a tag in the list to change its icon.'],
  ['lock', 'Private notes', 'Right-click a note and choose Lock note. The title stays visible, and images in the note are not encrypted. Links inside a locked note do not follow when another note is renamed.', 'Hold a note and tap Lock note. The title stays visible, and images in the note are not encrypted.'],
  ['arrow-left', 'History', 'Right-click the back or forward button to see the pages you visited.'],
  ['panel-top', 'Tabs', 'Right-click a tab for reading view and more options.'],
];

// The card at the top of the settings page: what this is, links, and a guide that folds out.
function addAboutCard(containerEl, plugin, guide) {
  const card = containerEl.createDiv('litegral-about');
  const header = card.createDiv('litegral-about-header');
  setIcon(header.createDiv('litegral-about-logo'), 'pen-line');
  const text = header.createDiv('litegral-about-text');
  const title = text.createDiv({ cls: 'litegral-about-title', text: plugin.manifest.name });
  title.createSpan({ cls: 'litegral-about-version', text: plugin.manifest.version });
  text.createDiv({ cls: 'litegral-about-description', text: plugin.manifest.description });

  const links = card.createDiv('litegral-about-links');
  for (const [icon, label, href] of LINKS) {
    const link = links.createEl('a', { cls: 'litegral-about-link', href, attr: { target: '_blank', rel: 'noopener' } });
    setIcon(link.createSpan({ cls: 'litegral-about-icon', attr: { 'data-icon': icon } }), icon);
    link.createSpan({ text: label });
  }

  const details = card.createEl('details', { cls: 'litegral-guide' });
  details.open = guide.open;
  details.addEventListener('toggle', () => { guide.open = details.open; });
  const summary = details.createEl('summary');
  setIcon(summary.createSpan('litegral-about-icon'), 'book-open');
  summary.createSpan({ text: 'Guide' });
  setIcon(summary.createSpan('litegral-guide-arrow'), 'chevron-right');
  for (const [icon, name, text, onMobile] of GUIDE) {
    if (Platform.isMobile && !onMobile) continue;
    const description = Platform.isMobile ? (onMobile === true ? text : onMobile)
      : text.replace('Ctrl', Platform.isMacOS ? 'Cmd' : 'Ctrl');
    const row = details.createDiv('litegral-guide-row');
    setIcon(row.createDiv('litegral-about-icon'), icon);
    const body = row.createDiv();
    body.createDiv({ cls: 'litegral-guide-name', text: name });
    body.createDiv({ cls: 'litegral-guide-text', text: description });
  }
}

// Shows only the settings with every word of the query in their name, description or group.
function filterSettings(containerEl, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  let found = 0;
  for (const group of containerEl.querySelectorAll('.litegral-settings-group')) {
    const heading = group.querySelector('.setting-item-heading')?.textContent ?? '';
    let shown = 0;
    for (const item of group.querySelectorAll('.setting-item:not(.setting-item-heading)')) {
      const text = `${heading} ${item.querySelector('.setting-item-info')?.textContent}`.toLowerCase();
      const fits = words.every((word) => text.includes(word));
      item.toggle(fits);
      if (fits) shown++;
    }
    group.toggle(shown > 0);
    found += shown;
  }
  containerEl.querySelector('.litegral-settings-empty').toggle(!found);
}

export function createSettingTab(plugin) {
  addIcon('litegral-kofi', KOFI_ICON);
  const guide = { open: false };
  const usable = OPTION_LIST.map(([key]) => key).filter(isUsable);
  return new class extends PluginSettingTab {
    query = '';

    hide() {
      this.query = '';
      super.hide();
    }

    redraw() {
      const { scrollTop } = this.containerEl;
      this.display();
      this.containerEl.scrollTop = scrollTop;
    }

    addToolbar() {
      const bar = this.containerEl.createDiv('litegral-settings-bar');
      new SearchComponent(bar).setPlaceholder('Search Prose').setValue(this.query).onChange((query) => {
        this.query = query;
        filterSettings(this.containerEl, query);
      });
      for (const on of [true, false]) {
        new ButtonComponent(bar)
          .setButtonText(on ? 'Enable all' : 'Disable all')
          .setDisabled(usable.every((key) => !!plugin.options[key] === on))
          .onClick(() => this.setAll(on));
      }
    }

    // One click changes every choice, so it can be taken back.
    async setAll(on) {
      const before = Object.fromEntries(usable.map((key) => [key, plugin.options[key]]));
      await plugin.setOptions(Object.fromEntries(usable.map((key) => [key, on])));
      this.redraw();
      const notice = new Notice(createFragment((text) => {
        text.appendText(on ? 'Everything is on. ' : 'Everything is off. ');
        text.createEl('a', { text: 'Undo', attr: { role: 'button', tabindex: '0' } }).addEventListener('click', async () => {
          notice.hide();
          await plugin.setOptions(before);
          if (this.containerEl.isConnected) this.redraw();
        });
      }), 10000);
    }

    display() {
      const { containerEl } = this;
      containerEl.empty();
      addAboutCard(containerEl, plugin, guide);
      this.addToolbar();
      for (const [group, all] of Object.entries(OPTIONS)) {
        const options = all.filter(([key]) => isUsable(key));
        if (!options.length) continue;
        const groupEl = containerEl.createDiv('litegral-settings-group');
        new Setting(groupEl).setName(group).setHeading();
        for (const [key, name, description, needs] of options) {
          const available = !needs || !isUsable(needs) || plugin.isOn(needs);
          const parent = OPTION_LIST.find(([other]) => other === needs)?.[1];
          new Setting(groupEl)
            .setName(name)
            .setDesc(available ? description : `${description} Needs "${parent}".`)
            .setDisabled(!available)
            .addToggle((toggle) => toggle
              .setValue(plugin.isOn(key))
              .setDisabled(!available)
              .onChange(async (on) => {
                await plugin.setOption(key, on);
                if (key !== 'privateNotes' && key !== 'templates' && !OPTION_LIST.some(([, , , other]) => other === key)) return;
                this.redraw(); // others depend on this one
              }));
          if (key === 'templates' && plugin.isOn(key)) plugin.templates.addSettings(groupEl);
        }
        if (group === 'Private notes' && plugin.isOn('privateNotes')) {
          plugin.privateNotes.addSettings(groupEl.createDiv(), () => this.redraw());
        }
      }
      containerEl.createDiv({ cls: 'litegral-settings-empty', text: 'No settings found' });
      filterSettings(containerEl, this.query);
    }
  }(plugin.app, plugin);
}
