import { Modal, setIcon } from 'obsidian';
import { LIST_HEADING, TAG_FILTER } from '../events.js';

// Slides up from the bottom: all notes, the lists and the tags. The rows are the ones of the sidebar on a computer, so
// folding, long-press and changes work the same.
export class ListSheet extends Modal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
  }

  onOpen() {
    const { tagList } = this.plugin;
    const { workspace } = this.app;
    this.containerEl.addClass('litegral-sheet-container');
    this.modalEl.addClass('litegral-sheet');
    this.modalEl.setAttr('aria-label', 'Lists and tags');
    this.addGrip();
    const all = this.contentEl.createDiv({ cls: 'litegral-list-row litegral-all-notes', attr: { role: 'button', tabindex: '0' } });
    setIcon(all.createDiv('litegral-tag-icon'), 'notebook-text');
    all.createDiv({ cls: 'litegral-tag-name', text: 'Notes' });
    const showAll = () => tagList.select(null);
    all.addEventListener('click', showAll);
    all.addEventListener('keydown', (evt) => { if (evt.key === 'Enter' || evt.key === ' ') showAll(); });
    this.contentEl.append(tagList.listsEl);
    if (this.plugin.isOn('tagList')) this.contentEl.append(tagList.el);
    const mark = () => all.toggleClass('is-active', !tagList.current);
    mark();
    // Choosing any row closes the sheet. Choosing the one that is already shown changes nothing, so that is seen here.
    this.contentEl.addEventListener('click', (evt) => {
      if (evt.target.closest('.litegral-tag, .litegral-list-row') && !evt.target.closest('.litegral-tag-arrow')) this.close();
    });
    this.refs = [workspace.on(TAG_FILTER, mark), workspace.on(LIST_HEADING, mark)];
  }

  // The sheet follows a finger that pulls it down.
  addGrip() {
    const grip = createDiv('litegral-sheet-grip');
    this.modalEl.prepend(grip);
    let start = null;
    const move = (by) => { this.modalEl.style.translate = by ? `0 ${by}px` : ''; };
    grip.addEventListener('touchstart', (evt) => {
      start = { y: evt.touches[0].clientY, time: evt.timeStamp };
      this.modalEl.addClass('is-dragged');
    }, { passive: true });
    grip.addEventListener('touchmove', (evt) => {
      evt.preventDefault();
      if (start) move(Math.max(0, evt.touches[0].clientY - start.y));
    }, { passive: false });
    const end = (evt) => {
      if (!start) return;
      const by = evt.changedTouches[0].clientY - start.y;
      const isFlick = by > 24 && by / Math.max(1, evt.timeStamp - start.time) > 0.5;
      start = null;
      this.modalEl.removeClass('is-dragged');
      if (evt.type === 'touchend' && (isFlick || by > this.modalEl.offsetHeight / 3)) this.close();
      else move(0);
    };
    grip.addEventListener('touchend', end);
    grip.addEventListener('touchcancel', end);
    grip.addEventListener('click', () => this.close());
  }

  onClose() {
    for (const ref of this.refs ?? []) this.app.workspace.offref(ref);
    this.contentEl.empty();
  }
}
