import { getLinkpath } from 'obsidian';
import { isLockedText } from '../private-notes/encryption.js';

const TYPES = {
  image: ['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp'],
  pdf: ['pdf'],
  audio: ['3gp', 'flac', 'm4a', 'mp3', 'oga', 'ogg', 'opus', 'wav'],
  video: ['mkv', 'mov', 'mp4', 'ogv', 'webm'],
};
const TYPE_OF = new Map(Object.entries(TYPES).flatMap(([type, list]) => list.map((extension) => [extension, type])));
const NOT_MEDIA = new Set(['md', 'canvas', 'base']); // the note list shows these
const LINK = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|\]\(<?([^)>\s]+)>?(?:\s[^)]*)?\)/g;

export const typeOf = (file) => TYPE_OF.get(file.extension.toLowerCase()) ?? 'other';
export const isMedia = (file) => !NOT_MEDIA.has(file.extension);
// Copying or syncing a vault can reset either date, but only to a later one.
export const addedTime = ({ stat }) => Math.min(stat.ctime, stat.mtime);

// The files that a text links to or shows.
export function linkedFiles(app, text, path) {
  const files = new Set();
  for (const [, wiki, plain] of text.matchAll(LINK)) {
    let link = wiki ?? plain;
    if (plain) try { link = decodeURIComponent(plain); } catch { /* not encoded */ }
    const file = app.metadataCache.getFirstLinkpathDest(getLinkpath(link), path);
    if (file) files.add(file);
  }
  return files;
}

// Knows which notes and canvases use which files.
export class MediaUses {
  constructor(plugin) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.canvases = new Map(); // TFile -> { mtime, files }
  }

  // Returns { uses: file -> set of notes, isComplete }. It is not complete while a note is locked: what
  // a locked note uses is as private as its text, so it is neither known nor saved anywhere.
  async read() {
    const { vault, metadataCache } = this.app;
    const { privateNotes } = this.plugin;
    const uses = new Map();
    const add = (file, note) => {
      if (!uses.has(file)) uses.set(file, new Set());
      uses.get(file).add(note);
    };
    for (const [path, links] of Object.entries(metadataCache.resolvedLinks)) {
      const note = vault.getFileByPath(path);
      if (!note || !Object.keys(links).length) continue;
      for (const target of Object.keys(links)) {
        const file = vault.getFileByPath(target);
        if (file && isMedia(file)) add(file, note);
      }
    }
    for (const file of vault.getFiles()) if (file.extension === 'canvas') for (const used of await this.inCanvas(file)) add(used, file);
    let isComplete = true;
    for (const note of privateNotes.files) {
      try {
        const raw = await vault.cachedRead(note);
        const text = isLockedText(raw) ? await privateNotes.peek(raw) : raw;
        if (typeof text !== 'string' || !privateNotes.keys.size) throw new Error('Locked');
        for (const file of linkedFiles(this.app, text, note.path)) if (isMedia(file)) add(file, note);
      } catch {
        isComplete = false;
      }
    }
    return { uses, isComplete };
  }

  async inCanvas(canvas) {
    const known = this.canvases.get(canvas);
    if (known?.mtime === canvas.stat.mtime) return known.files;
    const files = new Set();
    try {
      const raw = await this.app.vault.cachedRead(canvas);
      for (const { file, text, background } of (raw.trim() && JSON.parse(raw).nodes) || []) {
        for (const path of [file, background]) {
          const used = typeof path === 'string' && this.app.vault.getFileByPath(path);
          if (used && isMedia(used)) files.add(used);
        }
        if (typeof text === 'string') for (const used of linkedFiles(this.app, text, canvas.path)) if (isMedia(used)) files.add(used);
      }
    } catch { /* a damaged canvas uses nothing we can read */ }
    this.canvases.set(canvas, { mtime: canvas.stat.mtime, files });
    return files;
  }
}
