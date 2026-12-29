import { Component, MarkdownView, debounce, editorInfoField } from 'obsidian';
import { EditorView } from '@codemirror/view';

const MIN_HEADINGS = 2; // fewer need no outline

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
    this.jumped = 0;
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
    this.update();
  }

  remove() {
    window.clearTimeout(this.timer);
    window.cancelAnimationFrame(this.frame);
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
    this.headings = findHeadings(this.view.getViewData());
    if (this.headings.length < MIN_HEADINGS) this.headings = [];
    const shown = JSON.stringify(this.headings.map(({ level, text }) => [level, text]));
    if (shown !== this.shown) {
      this.shown = shown;
      this.current = -1;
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
    this.jumped = Date.now();
    this.setCurrent(i); // a heading near the end may not reach the top
    const { cm } = view.editor;
    if (view.getMode() === 'preview') view.previewMode.applyScroll(line);
    else cm.dispatch({ effects: EditorView.scrollIntoView(cm.state.doc.line(Math.min(line + 1, cm.state.doc.lines)).from, { y: 'start', yMargin: 24 }) });
  }

  // The line a little below the top of what is on screen.
  topLine() {
    const { view } = this;
    if (view.getMode() === 'preview') return (view.previewMode.getScroll() ?? 0) + 1;
    const { cm } = view.editor;
    const { top, height } = cm.scrollDOM.getBoundingClientRect();
    const block = cm.lineBlockAtHeight(top + Math.min(120, height / 4) - cm.documentTop);
    return cm.state.doc.lineAt(block.from).number - 1;
  }

  mark() {
    if (!this.headings.length || !this.el.clientHeight || Date.now() - this.jumped < 400) return;
    const line = this.topLine();
    this.setCurrent(Math.max(0, this.headings.findLastIndex((heading) => heading.line <= line)));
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
      const view = update.docChanged && update.state.field(editorInfoField, false);
      if (!this.bars.has(view)) return;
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
