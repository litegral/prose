import { moment } from 'obsidian';
import { LINE_PARTS } from './editor/slash-menu.js';
import { toPreview } from './note-list/preview.js';

export const UNTITLED = /^Untitled( \d+)?$/;
const USER_EVENTS = ['input', 'delete', 'move', 'undo', 'redo'];
const TITLE_LINES = 200; // how far down to look for one
const HEADING_LINES = 1000; // how far down to look for other headings

// A note's title is its first line of text, without its Markdown. Properties, code, math, tables, comments, and
// lines with only images or tags are passed over. "h1" is true if the note starts with an H1, "heading" if it starts
// with any heading. "main" is true if that heading stands for the whole note: an H1, or a lower one with no other of its
// level or above. So "## Ingredients" is not the main heading of a note that goes on with "## Steps".
export function findTitle(count, lineAt) {
  let n = 1;
  if (count && lineAt(1).trimEnd() === '---') {
    n = 2;
    while (n <= count && lineAt(n).trimEnd() !== '---') n++;
    n++;
  }
  let isFirst = true;
  let block = null; // what ends the block we are in
  for (const end = Math.min(count, n + TITLE_LINES); n <= end; n++) {
    const line = lineAt(n);
    if (!line.trim()) continue;
    const level = isFirst ? /^(#{1,6})[ \t]/.exec(line)?.[1].length : 0;
    isFirst = false;
    if (block) {
      if (line.includes(block)) block = null;
      continue;
    }
    const [, start] = /^\s*(?:>\s*)*(`{3,}|~{3,}|\$\$|%%)/.exec(line) ?? [];
    if (start) {
      if (!line.slice(line.indexOf(start) + start.length).includes(start)) block = start;
      continue;
    }
    if (/^\s*(?:>\s*)*[|<]/.test(line)) continue;
    const text = LINE_PARTS.exec(line.slice(0, 2000))[4].replace(/^\[![^\]]*\][+-]?/, '');
    const title = toPreview(text);
    if (title && !/^(?:#\S*\s*)+$/.test(title)) return { line: n, title, h1: level === 1, heading: !!level, main: level === 1 || (level > 1 && isMainHeading(count, lineAt, n, level)) };
  }
  return null;
}

function isMainHeading(count, lineAt, line, level) {
  let fence = null; // what ends the code we are in
  for (let n = line + 1; n <= Math.min(count, line + HEADING_LINES); n++) {
    const text = lineAt(n);
    const mark = /^\s*(`{3,}|~{3,})/.exec(text)?.[1];
    if (mark && (!fence || mark.startsWith(fence))) fence = fence ? null : mark;
    else if (!fence && /^(#{1,6})[ \t]+\S/.exec(text)?.[1].length <= level) return false;
  }
  return true;
}

// Whether the first line is the title of a note whose file has another name. Such names are mostly older than Prose, and
// often the only place that says what the note is, so plain text takes their place only if the user wants it to. Notes
// with properties may be rows of a base, known by their file name. Names of private files are not encrypted, so only
// their headings are used.
export function overridesName(plugin, file, title, hasProperties) {
  if (!title || hasProperties || keepsName(plugin.app, file)) return false;
  return title.main || (plugin.isOn('firstLineAlways') && (title.heading || !plugin.privateNotes.files.has(file)));
}

// Whether the note has properties, and whether the text below them starts with an H1, which may still be empty.
export function shapeOf(doc) {
  let n = 1;
  let hasProperties = false;
  if (doc.line(1).text.trimEnd() === '---') {
    while (++n <= doc.lines && doc.line(n).text.trimEnd() !== '---') if (doc.line(n).text.trim()) hasProperties = true;
    if (n > doc.lines) return { hasProperties: false, hasHeading: false }; // never closed, so it is text
    n++;
  }
  while (n <= doc.lines && !doc.line(n).text.trim()) n++;
  return { hasProperties, hasHeading: n <= doc.lines && /^#(?:[ \t]|$)/.test(doc.line(n).text) };
}

export const titleIn = (doc) => findTitle(doc.lines, (n) => doc.line(n).text);

export function findH1(doc) {
  const title = titleIn(doc);
  return title?.h1 ? title : null;
}

// Whether a file has the name its title gives it, perhaps with a number because that name was taken.
export function isNamedAfter(basename, title) {
  const name = toFilename(title);
  return !!name && (basename === name || (basename.startsWith(`${name} `) && /^\d+$/.test(basename.slice(name.length + 1))));
}

// False when Obsidian loads or syncs a note into the editor.
export function isUserEdit(update) {
  return update.transactions.some((tr) => USER_EVENTS.some((e) => tr.isUserEvent(e)));
}

export const NAME_LENGTH = 60;

export function toFilename(title) {
  const name = title
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1') // [[note|alias]] -> alias
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // [text](url) -> text
    .replace(/\s*:\s+/g, ' - ')
    .replace(/[\\/|:]/g, '-')
    .replace(/[*?"<>#^[\]`\p{Cc}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const letters = Array.from(name);
  let short = letters.slice(0, NAME_LENGTH).join('');
  if (letters.length > NAME_LENGTH && letters[NAME_LENGTH] !== ' ' && short.lastIndexOf(' ') > 20) {
    short = short.slice(0, short.lastIndexOf(' ')).replace(/[\s,;-]+$/, ''); // ends with a whole word
  }
  short = short.replace(/^[. ]+|[. ]+$/g, '');
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(short) ? `${short} note`.replace(/^([^.]+)\./, '$1-') : short;
}

// First free name in the folder; the note's own current name counts as free.
export function freeName(file, name) {
  const taken = new Set(
    file.parent.children.filter((f) => f !== file).map((f) => f.name.toLowerCase())
  );
  let candidate = name;
  for (let i = 2; taken.has(`${candidate}.md`.toLowerCase()); i++) candidate = `${name} ${i}`;
  return candidate;
}

const folderPath = (folder) => (folder ?? '').replace(/^\/+|\/+$/g, '');

// The folders of Obsidian's own Templates and of Templater.
export function templateFolders(app) {
  const core = app.internalPlugins?.plugins?.templates;
  return [...new Set([
    core?.enabled && core.instance?.options?.folder,
    app.plugins?.plugins?.['templater-obsidian']?.settings?.templates_folder,
  ].map((folder) => folderPath(folder || '')).filter(Boolean))];
}

// Returns a check for notes in a templates folder. Get it once when checking many notes.
export function templateCheck(app) {
  const folders = templateFolders(app).map((folder) => `${folder}/`);
  return (file) => folders.some((folder) => file.path.startsWith(folder));
}

function isDailyNote(app, file) {
  const daily = app.internalPlugins?.plugins?.['daily-notes'];
  if (!daily?.enabled) return false;
  const { folder, format } = daily.instance?.options ?? {};
  const start = folderPath(folder) && `${folderPath(folder)}/`;
  return file.path.startsWith(start)
    && moment(file.path.slice(start.length).replace(/\.md$/, ''), format || 'YYYY-MM-DD', true).isValid();
}

// Files that Obsidian or other tools look up by name.
const FIXED_NAME = /^(readme|Readme|README|AGENTS|CLAUDE|SKILL|CHANGELOG|CONTRIBUTING|LICENSE)$/;

export const keepsName = (app, file) => FIXED_NAME.test(file.basename) || templateCheck(app)(file) || isDailyNote(app, file);
export const isBlank = (text) => /^\s*#{0,6}\s*$/.test(text);
