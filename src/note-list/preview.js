import { getLinkpath, moment, parseYaml } from 'obsidian';

const TABLE_LINE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/; // the one below the header

// Tables as text: commas between cells, and a dot between rows.
function flattenTables(text) {
  if (!text.includes('|')) return text;
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const isTable = lines[i].includes('|') && lines[i + 1]?.includes('|') && TABLE_LINE.test(lines[i + 1]);
    if (!isTable) {
      out.push(lines[i]);
      continue;
    }
    const rows = [lines[i]];
    for (i += 2; i < lines.length && lines[i].includes('|'); i++) rows.push(lines[i]);
    i--;
    out.push(rows
      .map((row) => (row.match(/(?:\\.|[^|])+/g) ?? []).map((cell) => cell.replace(/\\\|/g, '|').trim()).filter(Boolean).join(', '))
      .filter(Boolean).join(' · '));
  }
  return out.join('\n');
}

// Body text for a card: no properties, no H1, no markdown symbols.
export function toPreview(markdown) {
  const text = markdown
    .replace(/^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/, '')
    .slice(0, 4000)
    .replace(/^\s*#(?:[ \t].*)?(?:\r?\n|$)/, '')
    .replace(/%%[\s\S]*?%%|<!--[\s\S]*?-->/g, '')
    .replace(/^[ \t]*(?:```|~~~).*$/gm, '')
    .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, '')
    .replace(/^[ \t]*(?:>[ \t]*)+(?:\[![^\]]*\][-+]?)?/gm, '');
  return flattenTables(text)
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\[.\][ \t]+)?/gm, '')
    .replace(/\*\*|~~|==|`/g, '')
    .replace(/(^|[^\w*])([*_])(?=\S)(.+?)\2(?!\w)/g, '$1$3')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

// A "created" property wins, because copying or syncing a vault can reset file dates.
export function createdTime(app, file) {
  const value = app.metadataCache.getFileCache(file)?.frontmatter?.created;
  if (typeof value === 'string') {
    const date = moment(value.trim(), moment.ISO_8601, true);
    if (date.isValid()) return date.valueOf();
  }
  return file.stat.ctime;
}

const CARD_IMAGES = 3;
const IMAGE_TYPES = new Set(['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp']);

// The note's first few images that are stored in the vault. Web images are left out, so
// showing the list never contacts other sites.
export function noteImages(app, file) {
  const { metadataCache } = app;
  const images = new Set();
  for (const { link } of metadataCache.getFileCache(file)?.embeds ?? []) {
    const image = metadataCache.getFirstLinkpathDest(getLinkpath(link), file.path);
    if (image && IMAGE_TYPES.has(image.extension.toLowerCase())) images.add(image);
    if (images.size === CARD_IMAGES) break;
  }
  return [...images];
}

// Two lines of blacked-out words for a locked note. The words are made up, so they tell nothing about the
// real text. The seed keeps them the same each time.
export function addCensoredText(el, seed) {
  el.empty();
  const text = el.createDiv({ cls: 'litegral-censored', attr: { role: 'img', 'aria-label': 'Locked' } });
  let state = Math.floor(seed) % 2147483647 || 1;
  const random = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  random();
  for (const share of [0.96, 0.5 + random() * 0.3]) {
    const line = text.createDiv('litegral-censored-line');
    line.style.width = `${Math.round(share * 100)}%`;
    const words = share > 0.9 ? 5 : 3;
    for (let i = 0; i < words; i++) line.createSpan().style.flexGrow = (1 + random() * 2.5).toFixed(2);
  }
}

// Files other than notes that the list shows, while Obsidian can open them. text() is the body of the card.
export const OTHER_FILES = {
  canvas: {
    label: 'Canvas',
    icon: 'layout-dashboard',
    text: (raw) => (raw.trim() ? JSON.parse(raw).nodes ?? [] : [])
      .map(({ type, text, file, label }) => (type === 'text' ? toPreview(text ?? '') : file?.split('/').pop().replace(/\.md$/, '') ?? label))
      .filter(Boolean).join(', ').slice(0, 300),
  },
  base: {
    label: 'Base',
    icon: 'layout-list',
    text: (raw) => (parseYaml(raw)?.views ?? []).map(({ name }) => name).filter(Boolean).join(', '),
  },
};

export const CARD_TAG = /(^|\s)#([^\s#,.;:!?'"“”‘’()[\]{}<>@$%^&*+=|\\`~]+)/g;
