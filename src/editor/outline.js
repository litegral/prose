import { Component, MarkdownView, debounce, editorInfoField } from 'obsidian';
import { EditorView } from '@codemirror/view';

const MIN_HEADINGS = 2; // fewer need no outline
const READING_LINE = 120; // px below the top of the page: a heading above it is the current one
const JUMP_TIME = 400; // ms

// The headings below the title as { line, level, text }, read from the text itself so private notes work too.
function findHeadings(text) {
  const lines = text.split('\n');
  const headings = [];
  // Skips the properties. If they are never closed, they are ordinary text.
  let n = lines[0].trimEnd() === '---' ? lines.findIndex((line, i) => i > 0 && line.trimEnd() === '---') + 1 : 0;
  let fence = null;
  let isTitle = true; // the first content of the note
  for (; n < lines.length; n++) {
    const line = lines[n];
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark?.startsWith(fence) && !line.trim().slice(mark.length)) fence = null;
      continue;
    }
    if (mark) fence = mark;
    const match = /^ {0,3}(#{1,6})[ \t]+(.*\S)/.exec(line);
    if (match && !(isTitle && match[1] === '#')) {
      const name = match[2]
        .replace(/\s+#+$|\s+\^[\w-]+$/g, '')
        .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/%%.*?%%|\*+|~~|==|`/g, '')
        .trim();
      if (name) headings.push({ line: n, level: match[1].length, text: name });
    }
    if (line.trim()) isTitle = false;
  }
  return headings;
}

// The bars at the right edge of one note, and the list that takes their place while the mouse is there.
class HeadingBars {
  constructor(view) {
    this.view = view;
    this.headings = [];
    this.shown = '';
    this.current = -1;
    this.frame = null;
    this.timer = null;
    this.jumped = null; // { i, time, top } after a click in the list
    this.el = view.contentEl.createEl('nav', 'litegral-toc'); // Obsidian would show an aria-label as a tooltip
    this.barsEl = this.el.createDiv('litegral-toc-bars');
    this.listEl = this.el.createDiv('litegral-toc-list');
    this.el.addEventListener('mouseenter', (evt) => { if (!evt.buttons) this.setOpen(true, 60); }); // not while selecting text
    this.el.addEventListener('mouseleave', () => this.setOpen(false, 150));
    this.onScroll = () => {
      this.frame ??= window.requestAnimationFrame(() => {
        this.frame = null;
        this.mark();
      });
    };
    view.contentEl.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
    // Without scrolling, headings also move when images load, text wraps anew, or Obsidian measures more of the note.
    this.sizes = new ResizeObserver(this.onScroll);
    this.update();
  }

  remove() {
    window.clearTimeout(this.timer);
    window.cancelAnimationFrame(this.frame);
    this.sizes.disconnect();
    this.view.contentEl.removeEventListener('scroll', this.onScroll, { capture: true });
    this.el.remove();
  }

  setOpen(open, delay) {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.el.toggleClass('is-open', open);
      if (open) this.listEl.children[this.current]?.scrollIntoView({ block: 'nearest' });
    }, delay);
  }

  update() {
    for (const el of [this.view.contentEl, this.view.editor?.cm?.contentDOM, this.view.previewMode?.renderer?.sizerEl]) if (el) this.sizes.observe(el);
    this.headings = findHeadings(this.view.getViewData());
    if (this.headings.length < MIN_HEADINGS) this.headings = [];
    const shown = JSON.stringify(this.headings.map(({ level, text }) => [level, text]));
    if (shown !== this.shown) {
      this.shown = shown;
      this.current = -1;
      this.jumped = null;
      this.barsEl.empty();
      this.listEl.empty();
      this.el.toggleClass('is-empty', !this.headings.length);
      const top = Math.min(...this.headings.map(({ level }) => level));
      this.headings.forEach(({ level, text }, i) => {
        this.barsEl.createDiv('litegral-toc-bar');
        const item = this.listEl.createDiv({ cls: 'litegral-toc-item', text, attr: { role: 'link' } });
        item.style.setProperty('--depth', String(Math.min(level - top, 3)));
        item.addEventListener('mousedown', (evt) => evt.preventDefault()); // the cursor stays in the note
        item.addEventListener('click', () => this.jump(i));
      });
    }
    this.mark();
  }

  jump(i) {
    const { view } = this;
    const { line } = this.headings[i] ?? {};
    if (line === undefined) return;
    this.jumped = { i, time: Date.now(), top: null };
    this.setCurrent(i); // a heading near the end may not reach the top
    const { cm } = view.editor;
    if (view.getMode() === 'preview') view.previewMode.applyScroll(line);
    else cm.dispatch({ effects: EditorView.scrollIntoView(cm.state.doc.line(Math.min(line + 1, cm.state.doc.lines)).from, { y: 'start', yMargin: 24 }) });
  }

  // What scrolls, and where lines are on the page, in px below its top. lineAt() is the last line that starts above
  // a height, and topOf() is null while the line is not drawn.
  page() {
    const { view } = this;
    if (view.getMode() === 'preview') {
      const el = view.previewMode.containerEl.querySelector('.markdown-preview-view') ?? view.previewMode.containerEl;
      const sections = view.previewMode.renderer?.sections; // not documented
      if (!Array.isArray(sections)) return { el, lineAt: () => (view.previewMode.getScroll() ?? 0) + 1, topOf: () => null };
      const { top } = el.getBoundingClientRect();
      const drawn = sections.filter((section) => section.shown !== false && section.el?.isConnected && section.el.offsetHeight && section.start);
      const topOf = (section) => section.el.getBoundingClientRect().top - top;
      return {
        el,
        lineAt: (y) => (drawn.findLast((section) => topOf(section) <= y) ?? drawn[0])?.start.line ?? 0,
        topOf: (line) => {
          const section = drawn.find(({ start, end }) => start.line <= line && line <= end.line);
          return section ? topOf(section) : null;
        },
      };
    }
    const { cm } = view.editor;
    const { doc } = cm.state;
    const shift = cm.documentTop - cm.scrollDOM.getBoundingClientRect().top;
    return {
      el: cm.scrollDOM,
      lineAt: (y) => doc.lineAt(cm.lineBlockAtHeight(y - shift).from).number - 1,
      topOf: (line) => cm.lineBlockAt(doc.line(Math.min(line + 1, doc.lines)).from).top + shift,
    };
  }

  // The headings of a short last part never get up to the reading line. So towards the end of the note the line moves
  // down to meet them: each has its turn, and at the very end the last one is current.
  readingLine({ el, topOf }) {
    const { scrollTop, clientHeight } = el;
    const base = Math.min(READING_LINE, clientHeight / 4);
    const max = el.scrollHeight - clientHeight;
    const left = Math.max(0, max - scrollTop);
    const last = topOf(this.headings.at(-1).line);
    const end = last === null ? 0 : last - left + 2; // where the last heading is once the page is at its end
    if (end <= base) return base;
    const way = Math.min(end - base, max);
    return left < 2 ? end : base + (end - base) * Math.max(0, 1 - left / way);
  }

  mark() {
    if (!this.headings.length || !this.el.clientHeight) return;
    const page = this.page();
    const { scrollTop, scrollHeight, clientHeight } = page.el;
    if (this.jumped) { // the clicked heading stays current until the user scrolls on
      if (Date.now() - this.jumped.time < JUMP_TIME) this.jumped.top = scrollTop;
      this.jumped.top ??= scrollTop;
      if (Math.abs(scrollTop - this.jumped.top) < 24) return;
      this.jumped = null;
    }
    let line = 0;
    if (scrollHeight - clientHeight > 1) line = page.lineAt(this.readingLine(page));
    else if (this.view.getMode() === 'source') line = this.cursorLine(); // all in view: where the user writes
    this.setCurrent(Math.max(0, this.headings.findLastIndex((heading) => heading.line <= line)));
  }

  cursorLine() {
    const { cm } = this.view.editor;
    return cm.hasFocus ? cm.state.doc.lineAt(cm.state.selection.main.head).number - 1 : 0;
  }

  setCurrent(i) {
    if (i === this.current) return;
    for (const el of [this.barsEl, this.listEl]) {
      el.children[this.current]?.removeClass('is-current');
      el.children[i]?.addClass('is-current');
    }
    this.current = i;
  }
}

// Feature: a small bar for each heading at the right edge of a note, which opens into a list of the headings.
export class Outline extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
    this.bars = new Map(); // view -> HeadingBars
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    const { workspace, metadataCache } = this.app;
    const changed = new Set();
    const updateChanged = debounce(() => {
      for (const view of changed) this.update(view);
      changed.clear();
    }, 200);
    this.plugin.addEditorExtension(this, EditorView.updateListener.of((update) => {
      const view = update.state.field(editorInfoField, false);
      if (!this.bars.has(view) || view.editor?.cm !== update.view) return;
      if (update.geometryChanged || update.viewportChanged || update.selectionSet || update.focusChanged) this.bars.get(view).onScroll();
      if (!update.docChanged) return;
      changed.add(view);
      updateChanged();
    }));
    this.registerEvent(metadataCache.on('changed', (file) => {
      for (const [view, bars] of this.bars) if (view.file === file) bars.update();
    }));
    for (const name of ['layout-change', 'file-open']) this.registerEvent(workspace.on(name, () => this.place()));
    workspace.onLayoutReady(() => this.place());
    this.register(() => {
      updateChanged.cancel();
      for (const bars of this.bars.values()) bars.remove();
      this.bars.clear();
    });
  }

  update(view) { this.bars.get(view)?.update(); }

  place() {
    const views = new Set();
    this.app.workspace.iterateAllLeaves((leaf) => {
      const root = leaf.getRoot();
      const { leftSplit, rightSplit } = this.app.workspace;
      if (leaf.view instanceof MarkdownView && root !== leftSplit && root !== rightSplit) views.add(leaf.view);
    });
    for (const [view, bars] of this.bars) {
      if (views.has(view)) continue;
      bars.remove();
      this.bars.delete(view);
    }
    for (const view of views) {
      if (this.bars.has(view)) this.bars.get(view).update();
      else this.bars.set(view, new HeadingBars(view));
    }
  }
}
