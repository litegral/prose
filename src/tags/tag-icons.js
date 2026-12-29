import { Component, FuzzySuggestModal, Menu, getIcon, getIconIds, setIcon } from 'obsidian';
import { syntaxTree } from '@codemirror/language';
import { Decoration, ViewPlugin } from '@codemirror/view';
import { NOTES_VIEW } from '../note-list/notes-view.js';
import { fromBase64 } from '../private-notes/encryption.js';
import { ICON_DATA } from './icon-data.js';
import { IconMatcher } from './icon-matcher.js';

const unpack = (data) => new Response(new Blob([fromBase64(data)]).stream().pipeThrough(new DecompressionStream('deflate')));
const AUTO_ICONS_KEY = 'litegral-style:auto-icons'; // remembered per device

// Feature: every tag has an icon, in the navbar and in notes. It is matched to the tag's name,
// or taken from the parent tag; right-clicking a tag in the navbar changes it.
export class TagIcons extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
    this.chosen = {}; // lowercase tag -> icon, saved as "tagIcons"
    this.matcher = null; // loaded only when a tag without a remembered icon turns up
    this.loading = null;
    this.on = false;
    this.processing = false;
    this.auto = new Map(); // name -> icon or null
    this.version = 0;
    this.urls = new Map(); // icon -> CSS image
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    // Another version may match differently.
    const saved = this.app.loadLocalStorage(AUTO_ICONS_KEY);
    if (saved?.version === this.plugin.manifest.version) this.auto = new Map(saved.icons);
    this.on = true;
    this.register(() => {
      this.on = false;
      this.changed(); // back to "#"
    });
    this.plugin.addEditorExtension(this, this.editorExtension());
    // Obsidian removes this only with the whole plugin, so it is added once.
    if (!this.processing) this.plugin.registerMarkdownPostProcessor((el) => this.decorateReading(el));
    this.processing = true;
    this.loadChosen();
  }

  async loadChosen() {
    this.chosen = (await this.plugin.loadData())?.tagIcons ?? {};
    this.changed();
  }

  loadMatcher() {
    this.loading ??= (async () => {
      try {
        const [icons, words, vectors] = await Promise.all(ICON_DATA.map(unpack));
        const available = new Set(getIconIds().map((id) => id.replace(/^lucide-/, '')));
        this.matcher = new IconMatcher(
          Object.fromEntries(Object.entries(await icons.json()).filter(([icon]) => available.has(icon))), (await words.text()).split('\n'), await vectors.arrayBuffer(),
        );
        this.changed();
      } catch (err) {
        console.error('Prose: no automatic tag icons', err); // tags keep their "#"
      }
    })();
  }

  match(name) {
    if (!this.auto.has(name)) {
      if (!this.matcher) {
        this.loadMatcher();
        return null;
      }
      this.auto.set(name, this.matcher.find(name));
    }
    return this.auto.get(name);
  }

  // Keeps the results for tags in use, so the next start needs no matching.
  remember(tags) {
    if (!this.on || !tags.length) return; // notes are not read yet
    const names = new Set(tags.map((key) => key.split('/').pop()));
    const icons = [...this.auto].filter(([name]) => names.has(name));
    this.app.saveLocalStorage(AUTO_ICONS_KEY, { version: this.plugin.manifest.version, icons });
  }

  // Null when nothing fits.
  find(tag) {
    if (!this.on) return null;
    const key = tag.toLowerCase();
    if (this.chosen[key]) return this.chosen[key];
    const icon = this.match(key.split('/').pop());
    if (icon) return icon;
    return key.includes('/') ? this.find(key.slice(0, key.lastIndexOf('/'))) : null;
  }

  async set(tag, icon) {
    const key = tag.toLowerCase();
    const change = (saved) => {
      const tagIcons = { ...saved };
      if (icon) tagIcons[key] = icon;
      else delete tagIcons[key];
      return tagIcons;
    };
    this.chosen = change(this.chosen);
    this.changed();
    await this.plugin.updateData((data) => ({ tagIcons: change(data?.tagIcons) }));
  }

  changed() {
    this.plugin.tagList.render();
    this.redrawNotes();
  }

  redrawNotes() {
    this.version++;
    this.app.workspace.updateOptions(); // redraws the tags in open editors
    for (const { view } of this.app.workspace.getLeavesOfType(NOTES_VIEW)) view.drawTags?.();
    this.app.workspace.iterateAllLeaves((leaf) => {
      for (const el of leaf.view?.containerEl?.querySelectorAll('.markdown-reading-view a.tag') ?? []) this.decorateLink(el);
    });
  }

  // "addItems" puts its own items first.
  showMenu(tag, evt, addItems) {
    evt.preventDefault();
    const menu = new Menu();
    addItems(menu);
    if (this.on) this.addIconItems(menu, tag);
    menu.showAtMouseEvent(evt);
  }

  addIconItems(menu, tag) {
    menu.addSeparator();
    menu.addItem((item) => item.setTitle('Change icon').setIcon('smile-plus').onClick(() => this.pick(tag)));
    if (this.chosen[tag.toLowerCase()]) {
      menu.addItem((item) => item.setTitle('Reset icon').setIcon('rotate-ccw').onClick(() => this.set(tag, null)));
    }
  }

  pick(tag, icons = this) {
    const label = (id) => id.replace(/^lucide-/, '').replace(/-/g, ' ');
    class IconPicker extends FuzzySuggestModal {
      getItems() { return getIconIds().filter((id) => id.startsWith('lucide-')); }
      getItemText(id) { return label(id); }
      renderSuggestion({ item }, el) {
        el.addClass('litegral-icon-option');
        setIcon(el.createDiv('litegral-tag-icon'), item);
        el.createDiv({ text: label(item) });
      }
      onChooseItem(id) { icons.set(tag, id); }
    }
    const modal = new IconPicker(this.app);
    modal.setPlaceholder(`Icon for #${tag}`);
    modal.open();
  }

  // The icon as a CSS mask, so it takes the color of the tag's text.
  url(icon) {
    if (!this.urls.has(icon)) {
      const svg = getIcon(icon);
      svg?.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      this.urls.set(icon, svg ? `url("data:image/svg+xml,${encodeURIComponent(svg.outerHTML)}")` : null);
    }
    return this.urls.get(icon);
  }

  // Draws the icon over the "#". The character stays in place, so typing and the cursor are unaffected.
  editorExtension(icons = this) {
    const build = (view) => {
      const marks = [];
      for (const { from, to } of view.visibleRanges) {
        syntaxTree(view.state).iterate({
          from,
          to,
          enter: (node) => {
            if (!node.name.includes('hashtag-end')) return;
            const tag = view.state.sliceDoc(node.from, node.to);
            // A tag still being typed is not in the list yet, and keeps its "#".
            const icon = icons.plugin.tagList.tags.has(tag.toLowerCase()) && icons.find(tag);
            const url = icon && icons.url(icon);
            if (!url || view.state.sliceDoc(node.from - 1, node.from) !== '#') return;
            marks.push(Decoration.mark({
              class: 'litegral-tag-hash', attributes: { style: `--litegral-tag-icon: ${url}` },
            }).range(node.from - 1, node.from));
          },
        });
      }
      return Decoration.set(marks, true);
    };
    return ViewPlugin.fromClass(class {
      constructor(view) { this.draw(view); }
      draw(view) {
        this.version = icons.version;
        this.tree = syntaxTree(view.state);
        this.decorations = build(view);
      }
      update(update) {
        if (update.docChanged || update.viewportChanged || this.version !== icons.version
          || this.tree !== syntaxTree(update.state)) this.draw(update.view);
      }
    }, { decorations: (value) => value.decorations });
  }

  decorateReading(el) {
    for (const link of el.querySelectorAll('a.tag')) this.decorateLink(link);
  }

  decorateLink(link) {
    const tag = link.textContent.replace(/^#/, '');
    const icon = this.find(tag);
    const url = icon && this.url(icon);
    link.empty();
    if (!url) {
      link.setText(`#${tag}`);
      return;
    }
    link.createSpan({ cls: 'litegral-tag-hash', text: '#' }).style.setProperty('--litegral-tag-icon', url);
    link.appendText(tag);
  }
}
