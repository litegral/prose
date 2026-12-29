import { getAllTags } from 'obsidian';

// Every tag of a note, plus the parents of nested ones: #work/ideas also counts as #work.
// Maps the lowercase tag to the way it is written; Obsidian ignores case in tags.
export function noteTags(app, file) {
  const tags = new Map();
  const cache = app.metadataCache.getFileCache(file);
  for (const tag of (cache && getAllTags(cache)) ?? []) {
    const parts = tag.replace(/^#/, '').split('/').filter(Boolean);
    for (let i = 1; i <= parts.length; i++) {
      const name = parts.slice(0, i).join('/');
      if (!tags.has(name.toLowerCase())) tags.set(name.toLowerCase(), name);
    }
  }
  return tags;
}
