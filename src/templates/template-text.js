import { moment } from 'obsidian';
import { isNamedAfter } from '../notes.js';

const TITLE = /\{\{title\}\}/gi;
const DATE = /\{\{(date|time)(?::(.*?))?\}\}/gi;
const CARET = '\0'; // marks where the cursor goes while the rest changes

export const TITLE_LINE = '# {{title}}';
export const usesTemplater = (text) => /<%[\s\S]*?%>/.test(text);

const withoutReturns = (text) => text.replace(/\r\n?/g, '\n');
// Where the text begins, after the properties.
const bodyStart = (text) => /^---[ \t]*\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$)/.exec(text)?.[0].length ?? 0;

// Dates and times the way Obsidian's own Templates writes them.
export function fillDates(text, { dateFormat, timeFormat } = {}, now = moment()) {
  return text.replace(DATE, (all, kind, format) => now.format(format || (kind.toLowerCase() === 'date' ? dateFormat || 'YYYY-MM-DD' : timeFormat || 'HH:mm')));
}

// The first line with text, if it is an H1.
function firstHeading(text) {
  const start = bodyStart(text);
  const [, space, line] = /^(\s*\n)?(.*)/.exec(text.slice(start));
  if (!/^#(?:[ \t]|$)/.test(line)) return null;
  const from = start + (space?.length ?? 0);
  return { from, to: from + line.length, title: line.slice(1).trim() };
}

// Whether the heading only stands for the title of the note to be made: {{title}}, nothing, or the template's own name.
const isPlaceholder = (title, name) => !title || /^\{\{title\}\}$/i.test(title) || isNamedAfter(name, title);

// The text of a new note. "title" is one the template sets itself, or null if the user is to type it at "caret".
// "slots" are the other places that show the title once there is one.
export function startNote(template, name, formats) {
  let text = fillDates(withoutReturns(template), formats);
  const heading = firstHeading(text);
  const hasTitle = heading && !isPlaceholder(heading.title, name);
  if (hasTitle && !/\{\{title\}\}/i.test(heading.title)) {
    text = text.replace(TITLE, () => heading.title);
    return { text, slots: [], title: heading.title, caret: firstHeading(text).to };
  }
  if (hasTitle) { // such as "Meeting with {{title}}"
    const line = text.slice(heading.from, heading.to).replace(/\{\{title\}\}/i, CARET);
    text = text.slice(0, heading.from) + line + text.slice(heading.to);
  } else if (heading) {
    text = `${text.slice(0, heading.from)}# ${CARET}${text.slice(heading.to)}`;
  } else {
    const start = bodyStart(text);
    const before = text.slice(0, start);
    text = `${before}${before && !before.endsWith('\n') ? '\n' : ''}# ${CARET}\n${/^\s*(?:\n|$)/.test(text.slice(start)) ? '' : '\n'}${text.slice(start)}`;
  }
  const { text: plain, slots, caret } = takeSlots(text);
  return { text: plain, slots, title: null, caret };
}

// Takes every {{title}} out and says where it was.
export function takeSlots(text) {
  const slots = [];
  let caret = 0;
  let out = '';
  let last = 0;
  for (const match of text.matchAll(/\0|\{\{title\}\}/gi)) {
    out += text.slice(last, match.index);
    last = match.index + match[0].length;
    if (match[0] === CARET) caret = out.length;
    else slots.push(out.length);
  }
  return { text: out + text.slice(last), slots, caret };
}

// A title as it can stand at this place: some signs would break the properties.
export function titleAt(text, at, title) {
  if (at >= bodyStart(text)) return title;
  const line = text.slice(text.lastIndexOf('\n', at - 1) + 1, at);
  const rest = /^.*/.exec(text.slice(at))[0];
  if (/"[^"]*$/.test(line)) return title.replace(/[\\"]/g, '\\$&');
  if (/'[^']*$/.test(line)) return title.replace(/'/g, '\'\'');
  const isWhole = /(?::|-)\s+$/.test(line) && !rest.trim();
  return isWhole && !/^[\p{L}][\p{L}\p{N} ,.()-]*$/u.test(title) ? JSON.stringify(title) : title;
}

// What goes into a note that exists: its title stays, and its properties are added separately.
export function insertedText(template, name, title, formats) {
  let text = fillDates(withoutReturns(template), formats);
  const heading = firstHeading(text);
  if (heading && isPlaceholder(heading.title, name)) text = text.slice(0, heading.from) + text.slice(heading.to);
  text = text.replace(TITLE, () => title);
  const start = bodyStart(text);
  const properties = text.slice(0, start).trim().split('\n').slice(1, -1).join('\n');
  return { properties, body: text.slice(start).replace(/^(?:[ \t]*\n)+/, '').trimEnd() };
}

// A note as a template: its title and the date it was made become those of each new note.
export function toTemplate(note, basename) {
  let text = withoutReturns(note);
  const start = bodyStart(text);
  const properties = text.slice(0, start).replace(/^(created:[ \t]*)(["']?)\d{4}-\d\d-\d\d(T?)( ?)\S*[ \t]*$/m, (all, key, quote, t, space) => {
    const format = `YYYY-MM-DD${t ? '[T]HH:mm:ss' : space ? ' HH:mm' : ''}`;
    return `${key}"{{date:${format}}}"`;
  });
  text = properties + text.slice(start);
  const heading = firstHeading(text);
  if (heading) return text.slice(0, heading.from) + TITLE_LINE + text.slice(heading.to);
  const [, space, line] = /^(\s*\n)?(.*)/.exec(text.slice(properties.length));
  const body = line.trim() && isNamedAfter(basename, line.trim()) ? text.slice(properties.length + (space?.length ?? 0) + line.length) : `\n\n${text.slice(properties.length).trimStart()}`;
  return `${properties}${TITLE_LINE}${body}`;
}

// The first lines, for a small picture of the page: [kind, text].
export function pageLines(template, name, formats, count = 14) {
  const text = fillDates(withoutReturns(template), formats);
  const heading = firstHeading(text);
  const lines = [];
  if (!heading || isPlaceholder(heading.title, name)) lines.push(['title is-empty', 'Title']);
  else lines.push(['title', heading.title.replace(TITLE, '…')]);
  for (const raw of text.slice(heading ? heading.to : bodyStart(text)).split('\n')) {
    if (lines.length >= count) break;
    const [, mark, words] = /^\s*(?:>\s*)*(#{1,6}\s|[-*+]\s\[.\]\s|[-*+]\s|\d+[.)]\s|)(.*)$/.exec(raw);
    const plain = words.replace(/<%[\s\S]*?%>/g, '…').replace(TITLE, '…').replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
      .replace(/\*\*|==|~~|`/g, '').trim();
    if (!plain && !mark) continue;
    const kind = mark.startsWith('#') ? 'heading' : /\[/.test(mark) ? 'task' : /\d/.test(mark) ? 'text' : mark ? 'item' : 'text';
    lines.push([kind, /\d/.test(mark) ? `${mark}${plain}` : plain]);
  }
  return lines;
}
