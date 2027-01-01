import { Component, MarkdownView, Notice, WorkspaceLeaf, editorInfoField } from 'obsidian';
import { EditorView } from '@codemirror/view';
import { DRAFT_NAME } from '../events.js';
import { UNTITLED, freeName, isNamedAfter, isUserEdit, keepsName, shapeOf, templateCheck, titleIn, toFilename } from '../notes.js';
import { toPreview } from '../note-list/preview.js';

const HAS_H1 = 'litegral-has-h1';

// Whether a line of the note still says its name. A title can be out of reach for a moment without being cleared, such
// as while the properties above it are missing their last ---.
function hasLineNamed(doc, basename) {
  for (let n = 1; n <= Math.min(doc.lines, 300); n++) {
    if (isNamedAfter(basename, toPreview(doc.line(n).text.slice(0, 2000).replace(/^[\s>#-]+/, '')))) return true;
  }
  return false;
}

// Feature: the first line is the note's title, and the filename follows it. An H1 always names its file. Any other
// line does so only if the file is untitled or already has that name, so names chosen by hand stay.
// A note with properties may be a row of a base, which is known by its file name. There, even an H1 names the file only
// if it already did, or if the file is still untitled. If the text does not say the name, Obsidian's inline title does.
export class TitleSync extends Component {
  constructor(plugin) {
    super();
    this.plugin = plugin;
    this.app = plugin.app;
  }

  onload() {
    this.pending = null; // { file, title } waiting for the cursor to leave the title. No title: it was cleared
    this.following = new WeakSet(); // files named after their first line
    this.renaming = null;
    this.shown = new WeakSet(); // views whose inline title is on because the name is nowhere else
    this.registerEvent(this.app.vault.on('rename', (file) => {
      if (file !== this.renaming) this.following.delete(file); // renamed by hand
    }));

    this.plugin.addEditorExtension(this, EditorView.updateListener.of((u) => this.onUpdate(u)));
    this.registerEvent(this.app.workspace.on('file-open', () => this.flush()));
    for (const name of ['file-open', 'layout-change']) this.registerEvent(this.app.workspace.on(name, () => this.markTitles()));
    this.app.workspace.onLayoutReady(() => this.markTitles());
    this.register(() => {
      this.markTitles(false);
      this.eachView((view) => this.showName(view, false));
    });
    this.patchOpenFile();
  }

  eachView(action) {
    this.app.workspace.iterateAllLeaves(({ view }) => { if (view instanceof MarkdownView && view.editor?.cm?.state?.doc) action(view); });
  }

  // Whether the text itself shows what the note is called, or is about to.
  repeatsName(file, doc) {
    if (!file) return !!titleIn(doc)?.h1;
    const { hasProperties, hasHeading } = shapeOf(doc);
    const title = titleIn(doc);
    if (title && isNamedAfter(file.basename, title.title)) return true;
    if (hasHeading) return !hasProperties || UNTITLED.test(file.basename) || this.following.has(file);
    // Cleared: its old name is about to go too, and showing it would look like a heading that cannot be deleted.
    if (this.pending?.file === file && this.pending.title === null) return true;
    if (this.following.has(file)) return !!title;
    return UNTITLED.test(file.basename) && !hasProperties;
  }

  mark(view, on = true) {
    const { file } = view;
    // Still loading: an empty page does not say the name yet, and the title would show twice once it does.
    if (on && file && typeof view.data !== 'string' && !view.litegralPrivate) return this.markLater(view, file);
    const isLocked = !!view.litegralPrivate && !view.litegralPrivate.open; // the page is empty, the note is not
    const repeats = on && !!file && (isLocked || templateCheck(this.app)(file) || this.repeatsName(file, view.editor.cm.state.doc));
    view.contentEl.toggleClass(HAS_H1, repeats);
    this.showName(view, on && !!file && !repeats);
  }

  markLater(view, file, tries = 60) {
    window.setTimeout(() => {
      if (view.file !== file || !this._loaded) return;
      if (typeof view.data === 'string' || !tries) this.markTitles();
      else this.markLater(view, file, tries - 1);
    }, 50);
  }

  // Turns the inline title on for this note, also if it is off in Obsidian's settings.
  showName(view, on) {
    if (on === this.shown.has(view) || typeof view.updateInlineTitleDisplay !== 'function' || typeof view.getInlineTitleShown !== 'function') return;
    if (on) {
      this.shown.add(view);
      view.getInlineTitleShown = () => true;
    } else {
      this.shown.delete(view);
      delete view.getInlineTitleShown;
    }
    view.updateInlineTitleDisplay();
  }

  // Marks notes that start with their title. styles.css then leaves out Obsidian's inline title, which would repeat it.
  markTitles(on = true) {
    this.eachView((view) => this.mark(view, on));
  }

  // Obsidian opens new notes with its own title field focused (eState.rename).
  // Step in before the note opens so the cursor starts in the H1 instead.
  patchOpenFile(feature = this) {
    const proto = WorkspaceLeaf.prototype;
    const original = proto.openFile;
    let active = true;
    const patched = async function (file, openState) {
      const state = active ? await feature.startInH1(this, file, openState) : openState;
      return original.call(this, file, state);
    };
    proto.openFile = patched;
    this.register(() => {
      active = false;
      // If another plugin patched on top, leave the chain alone; ours is now a pass-through.
      if (proto.openFile === patched) proto.openFile = original;
    });
  }

  // For a note created moments ago and still empty: write the H1 and aim the cursor at it.
  // Notes created from a link get their name as the H1.
  async startInH1(leaf, file, openState) {
    // Not ctime: Windows hands a new "Untitled.md" the creation time of one renamed or deleted seconds ago.
    const isNew = file?.extension === 'md' && file.stat.size === 0 && Date.now() - file.stat.mtime < 2000;
    if (!isNew) return openState;
    const untitled = UNTITLED.test(file.basename);
    const tag = untitled ? this.plugin.tagList.shown() : null; // a note made in a tag's list belongs to it
    const heading = untitled ? `# ${tag ? `\n\n#${tag}` : ''}` : `# ${file.basename}\n`;
    if (untitled && this.plugin.isOn('blankNotes')) this.plugin.blankNotes.add(file, { tag });
    try {
      const content = await this.app.vault.process(file, (data) => data || heading);
      if (content !== heading) return openState;
    } catch (err) {
      console.error('Prose: could not add the H1', err);
      return openState;
    }
    const { rename, ...eState } = openState?.eState ?? {};
    // Setting a cursor also takes focus on desktop, so leave background tabs alone.
    if (openState?.active ?? leaf === this.app.workspace.activeLeaf) {
      const pos = untitled ? { line: 0, ch: 2 } : { line: 1, ch: 0 };
      Object.assign(eState, { cursor: { from: pos, to: pos }, focus: true, focusOnMobile: true });
    }
    return { ...openState, eState };
  }

  onUpdate(update) {
    if (update.docChanged) {
      this.trackEdit(update);
      const view = update.state.field(editorInfoField, false);
      if (view instanceof MarkdownView && view.editor?.cm === update.view) this.mark(view);
    }
    if (!this.pending) return;

    const info = update.state.field(editorInfoField, false);
    if (!info || info.file !== this.pending.file) return;
    const title = titleIn(update.state.doc);
    const cursorLine = update.state.doc.lineAt(update.state.selection.main.head).number;
    const lostFocus = update.focusChanged && !update.view.hasFocus;
    if (this.pending.title === null && !lostFocus) return; // perhaps about to type another
    if (lostFocus || !title || cursorLine !== title.line) window.setTimeout(() => this.flush(), 0);
  }

  // Only edits made by the user count; loading or syncing a note does not.
  trackEdit(update) {
    if (!isUserEdit(update)) return;
    const info = update.state.field(editorInfoField, false);
    if (info?.litegralPrivate && !info.litegralPrivate.open) return; // locked: the page is empty, the note is not
    const file = info?.file;
    if (!file || file.extension !== 'md' || keepsName(this.app, file)) return;
    const before = titleIn(update.startState.doc);
    const after = titleIn(update.state.doc);
    if (before?.title === after?.title && before?.h1 === after?.h1) return;
    const { hasProperties } = shapeOf(update.state.doc);
    const isNew = UNTITLED.test(file.basename) && (!hasProperties || !!after?.h1);
    if (isNew || (before && isNamedAfter(file.basename, before.title))) this.following.add(file);
    // File names are not encrypted, so only a heading names a private note, never its first sentence.
    const names = after && ((after.h1 && (!hasProperties || this.following.has(file))) || (this.following.has(file) && !this.plugin.privateNotes.files.has(file)));
    // A title that is cleared takes its name with it, or the note would keep one that is nowhere in its text.
    const isCleared = !names && this.following.has(file) && !UNTITLED.test(file.basename)
      && !hasLineNamed(update.state.doc, file.basename);
    this.pending = names || isCleared ? { file, title: names ? after.title : null } : null;
    this.app.workspace.trigger(DRAFT_NAME, file, names ? after.title : isCleared ? 'Untitled' : null);
  }

  async flush() {
    if (!this.pending) return;
    const { file, title } = this.pending;
    this.pending = null;
    await this.renameToTitle(file, title);
    // Unless the user is already typing in this title again.
    if (this.pending?.file !== file) this.app.workspace.trigger(DRAFT_NAME, file, null);
  }

  async renameToTitle(file, title) {
    const wanted = title === null ? 'Untitled' : toFilename(title);
    if (!wanted || !file.parent) return;
    const name = freeName(file, wanted);
    if (name === file.basename) return;
    const folder = file.parent.path === '/' ? '' : `${file.parent.path}/`;
    try {
      this.renaming = file;
      await this.app.fileManager.renameFile(file, `${folder}${name}.md`);
      this.following.add(file);
      this.markTitles();
      if (title !== null && name !== wanted) new Notice(`"${wanted}" already exists, so this note was saved as "${name}".`);
    } catch (err) {
      new Notice(`Could not rename note: ${err.message}`);
    } finally {
      this.renaming = null;
    }
  }
}
