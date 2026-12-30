import { Component, getIcon, setIcon } from 'obsidian';
import { LIST_HEADING, TAG_FILTER } from '../events.js';
import { NOTES_VIEW } from '../note-list/notes-view.js';

// Feature: the sidebar toggle pinned to the window's corner, and a header on top of the list pane
// with the open panel's name and a new-note button.
export class SidebarHeader extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
    this.workspace = plugin.app.workspace;
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    this.addListHeader();
    this.pinToggle();
  }

  addListHeader() {
    const header = createDiv('litegral-list-header');
    const heading = header.createDiv('litegral-list-heading');
    const iconEl = heading.createDiv('litegral-list-icon');
    const title = heading.createDiv('litegral-list-title');
    setIcon(heading.createDiv('litegral-list-arrow'), 'chevron-down');
    heading.addEventListener('click', () => this.showOrderMenu(heading));
    heading.addEventListener('mousedown', (evt) => evt.preventDefault()); // a click leaves the focus in the note
    this.trackHover(heading);
    heading.addEventListener('keydown', (evt) => {
      if (evt.key !== 'Enter' && evt.key !== ' ') return;
      evt.preventDefault();
      this.showOrderMenu(heading);
    });
    let shownIcon = null;
    // With the navbar hidden, the sidebar button wears this icon until hovered; see styles.css.
    const badge = createDiv('litegral-toggle-badge');
    header.append(this.createNewNoteButton());
    // The top panel group can be replaced when panels are moved around.
    const update = () => {
      const group = this.workspace.leftSplit?.containerEl?.querySelector('.workspace-tabs.mod-top');
      const content = group?.querySelector(':scope > .workspace-tab-container');
      if (!content) return;
      if (header.nextElementSibling !== content) content.before(header);
      const tab = group.querySelector('.workspace-tab-header.is-active');
      const isNotes = tab?.dataset.type === NOTES_VIEW;
      const { tags, current } = this.plugin.tagList;
      const tag = isNotes ? tags.get(current) : null;
      const list = isNotes ? this.plugin.tagList.currentList() : null;
      const name = list?.[0] ?? tag?.split('/').pop() ?? tab?.querySelector('.workspace-tab-header-inner-title')?.textContent ?? '';
      const [first = '', ...rest] = name;
      const text = tag && !this.plugin.isOn('capitalTags') ? name : first.toLocaleUpperCase() + rest.join('');
      if (title.textContent !== text) title.setText(text);
      // A tag has its own icon; a panel has the one on its button.
      const icon = list ? getIcon(list[1]) : tag ? getIcon(this.plugin.tagIcons.find(tag) ?? 'hash')
        : tab?.querySelector('.workspace-tab-header-inner-icon > svg')?.cloneNode(true);
      if (shownIcon !== (icon?.outerHTML ?? '')) {
        shownIcon = icon?.outerHTML ?? '';
        iconEl.replaceChildren(...(icon ? [icon] : []));
        badge.replaceChildren(...(icon ? [icon.cloneNode(true)] : []));
      }
      const toggle = this.workspace.leftSidebarToggleButtonEl;
      if (toggle && badge.parentElement !== toggle) {
        toggle.append(badge);
        this.trackHover(toggle);
      }
      // Only the note list can be sorted.
      heading.toggleClass('has-menu', isNotes);
      const attributes = { role: 'button', tabindex: '0', 'aria-haspopup': 'menu' };
      for (const [key, value] of Object.entries(attributes)) heading.setAttr(key, isNotes ? value : null);
    };
    // Switching panels triggers "resize".
    for (const name of ['layout-change', 'resize', 'active-leaf-change', TAG_FILTER, LIST_HEADING]) {
      this.registerEvent(this.workspace.on(name, update));
    }
    this.workspace.onLayoutReady(update);
    this.register(() => {
      header.remove();
      badge.remove();
    });
  }

  // Adds is-hovered while the cursor is on the element. The space around these buttons drags the window, and
  // the system may not report the mouse leaving into it, which would leave CSS :hover stuck. So while hovered,
  // this also asks for the cursor's real position.
  trackHover(el) {
    let timer = null;
    const leave = () => {
      window.clearInterval(timer);
      timer = null;
      el.removeClass('is-hovered');
    };
    this.registerDomEvent(el, 'mouseenter', () => {
      window.clearInterval(timer);
      el.addClass('is-hovered');
      timer = window.setInterval(() => {
        const cursor = this.plugin.pageCursor();
        const { left, right, top, bottom } = el.getBoundingClientRect();
        if (!cursor || cursor.x < left || cursor.x > right || cursor.y < top || cursor.y > bottom) leave();
      }, 120);
    });
    this.registerDomEvent(el, 'mouseleave', leave);
    this.registerDomEvent(window, 'blur', leave);
    this.register(leave);
  }

  showOrderMenu(heading) {
    if (!heading.hasClass('has-menu')) return;
    this.plugin.showOrderMenu(heading);
  }

  // Creates a note the same way Ctrl+N does. The arrow beside it, shown on hover, lists what else can be created.
  createNewNoteButton() {
    const group = createDiv('litegral-new');
    const addButton = (cls, icon, label, action) => {
      const button = group.createDiv({ cls: `clickable-icon ${cls}`, attr: { role: 'button', tabindex: '0', 'aria-label': label } });
      setIcon(button, icon);
      button.addEventListener('mousedown', (evt) => evt.preventDefault()); // a click leaves the focus in the note
      button.addEventListener('click', action);
      button.addEventListener('keydown', (evt) => {
        if (evt.key !== 'Enter' && evt.key !== ' ') return;
        evt.preventDefault();
        action(evt);
      });
      return button;
    };
    const showMenu = () => this.plugin.showNewMenu(group);
    addButton('litegral-new-more', 'chevron-down', 'More to create', showMenu).setAttr('aria-haspopup', 'menu');
    addButton('litegral-new-note', 'square-pen', 'New note', (evt) => this.plugin.newNote(evt));
    group.addEventListener('contextmenu', (evt) => {
      evt.preventDefault();
      showMenu();
    });
    this.trackHover(group);
    return group;
  }

  // Obsidian moves the toggle between the sidebar and the note tabs. Pin it to the corner of the
  // window instead, so it stays put while the sidebar opens and closes.
  pinToggle(feature = this) {
    const { workspace } = this;
    const original = workspace.updateFrameless;
    const button = workspace.leftSidebarToggleButtonEl;
    if (typeof original !== 'function' || !button) return;
    let active = true;
    // Obsidian places the button on every layout change, with an animation. Give it a stand-in
    // to place, so the real button never flickers.
    const patched = function (...args) {
      if (!active) return original.apply(this, args);
      const standIn = createDiv();
      this.leftSidebarToggleButtonEl = standIn;
      try {
        return original.apply(this, args);
      } finally {
        this.leftSidebarToggleButtonEl = button;
        feature.placeToggle(button, standIn.parentElement);
        standIn.remove();
      }
    };
    workspace.updateFrameless = patched;
    this.register(() => {
      active = false;
      if (workspace.updateFrameless === patched) workspace.updateFrameless = original;
      workspace.updateFrameless();
    });
    workspace.onLayoutReady(() => workspace.updateFrameless());
  }

  placeToggle(button, usualParent) {
    if (!usualParent) return; // Obsidian has not laid out the window yet
    const { leftRibbon, containerEl } = this.workspace;
    // With the ribbon showing, the button belongs there.
    const parent = usualParent === leftRibbon?.containerEl ? usualParent : containerEl;
    if (button.parentElement === parent) return;
    if (parent === containerEl) parent.append(button); // last, so it stays clickable over the window's drag area
    else parent.prepend(button);
  }
}
