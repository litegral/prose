// Reads the filters of a base well enough to tell which notes it is about. Obsidian offers no way to ask. Whatever is
// not understood gives undefined, which counts as "not known" all the way up, so nothing is hidden by mistake.

const VALUE = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|(-?\d+(?:\.\d+)?)|(true|false))$/;
const NAME = String.raw`(?:file\.[a-z]+|note\["[^"]+"\]|note\.[\p{L}_][\p{L}\p{N}_-]*|[\p{L}_][\p{L}\p{N}_]*)`;
const CALL = new RegExp(String.raw`^(!?)\s*(?:(${NAME})\.)?(file\.)?(\w+)\((.*)\)$`, 'u');
const COMPARE = new RegExp(String.raw`^(${NAME})\s*(==|!=)\s*(.+)$`, 'u');

function toValue(text) {
  const match = VALUE.exec(text.trim());
  if (!match) return undefined;
  const [, double, single, number, flag] = match;
  if (number !== undefined) return Number(number);
  if (flag !== undefined) return flag === 'true';
  return (double ?? single).replace(/\\(.)/g, '$1');
}

// "a", "b" as values, or null if one of them is something else.
function toValues(text) {
  if (!text.trim()) return [];
  const parts = text.match(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^,\s][^,]*/g) ?? [];
  const values = parts.map(toValue);
  return values.includes(undefined) || text.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '').includes('(') ? null : values;
}

// The value behind a name. note: { path, name, basename, ext, folder, tags, properties }
function valueOf(name, note) {
  if (name.startsWith('file.')) {
    const key = name.slice(5);
    return ['path', 'name', 'basename', 'ext', 'folder', 'tags'].includes(key) ? note[key] : undefined;
  }
  const key = /^note\["(.+)"\]$/.exec(name)?.[1] ?? name.replace(/^note\./, '');
  const found = Object.keys(note.properties).find((one) => one.toLowerCase() === key.toLowerCase());
  return found === undefined ? null : note.properties[found];
}

const isPlain = (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value);
const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : value);
const isTag = (tags, tag) => typeof tag === 'string' && tags.has(tag.replace(/^#/, '').toLowerCase());

function call(subject, method, args, note) {
  if (subject === 'file' || subject === undefined) {
    if (method === 'hasTag') return args.some((tag) => isTag(note.tags, tag));
    if (method === 'inFolder') return args.length === 1 && typeof args[0] === 'string' && `${note.folder}/`.startsWith(`${args[0].replace(/^\/+|\/+$/g, '')}/`);
    if (method === 'hasProperty') return args.length === 1 && Object.keys(note.properties).some((key) => key.toLowerCase() === lower(args[0]));
    return undefined;
  }
  const value = valueOf(subject, note);
  if (value === undefined) return undefined;
  if (method === 'isEmpty' && !args.length) return subject === 'file.tags' ? !note.tags.size : value === null || value === '' || (Array.isArray(value) && !value.length);
  if (!args.length) return undefined;
  const has = subject === 'file.tags' ? (one) => isTag(note.tags, one)
    : Array.isArray(value) ? (one) => value.some((part) => part === one)
      : typeof value === 'string' ? (one) => typeof one === 'string' && value.includes(one)
        : value === null ? () => false : null;
  if (!has) return undefined;
  if (method === 'contains' && args.length === 1) return has(args[0]);
  if (method === 'containsAny') return args.some(has);
  if (method === 'containsAll') return args.every(has);
  if (typeof value === 'string' && typeof args[0] === 'string' && args.length === 1) {
    if (method === 'startsWith') return value.startsWith(args[0]);
    if (method === 'endsWith') return value.endsWith(args[0]);
  }
  return undefined;
}

// One line of a filter as a test for a note, or null if it is beyond this.
function readLine(text) {
  const line = String(text).trim();
  const compare = COMPARE.exec(line);
  if (compare) {
    const [, name, sign, right] = compare;
    const wanted = toValue(right);
    if (wanted === undefined || name === 'file.tags') return null;
    return (note) => {
      const value = valueOf(name, note);
      if (value === undefined || !isPlain(value)) return undefined;
      const folder = (one) => (name === 'file.folder' && typeof one === 'string' ? one.replace(/^\/+|\/+$/g, '') : one);
      return (folder(value) === folder(wanted)) === (sign === '==');
    };
  }
  const found = CALL.exec(line);
  if (!found) return null;
  const [, not, subject, file, method, list] = found;
  const args = toValues(list);
  if (!args || (!file && !subject)) return null;
  const known = file || subject === 'file' ? ['hasTag', 'inFolder', 'hasProperty'] : ['isEmpty', 'contains', 'containsAny', 'containsAll', 'startsWith', 'endsWith'];
  if (!known.includes(method)) return null;
  return (note) => {
    const result = call(file ? 'file' : subject, method, args, note);
    return result === undefined ? undefined : result !== !!not;
  };
}

const every = (tests) => (note) => {
  const all = tests.map((test) => test(note));
  return all.includes(false) ? false : all.includes(undefined) ? undefined : true;
};
const some = (tests) => (note) => {
  const all = tests.map((test) => test(note));
  return all.includes(true) ? true : all.includes(undefined) ? undefined : false;
};

function readFilter(filter) {
  if (typeof filter === 'string') return readLine(filter);
  const [[kind, list] = [], ...rest] = Object.entries(filter ?? {});
  if (rest.length || !['and', 'or', 'not'].includes(kind)) return null;
  const tests = [list ?? []].flat().map(readFilter);
  if (!tests.length || tests.includes(null)) return null;
  if (kind === 'and') return every(tests);
  const any = some(tests);
  return kind === 'or' ? any : (note) => { const result = any(note); return result === undefined ? undefined : !result; };
}

const isEmpty = (filter) => !filter || (typeof filter === 'object' && Object.values(filter).every((list) => ![list ?? []].flat().length));
// Something has to narrow the notes down. "Every note" or "all but these" is not what a base is about.
const isAbout = (filter) => (typeof filter === 'string' ? !/^!|!=|^file\.(?:ext|name)\b.*==/.test(filter.trim())
  : filter.and ? [filter.and].flat().some(isAbout) : filter.or ? [filter.or].flat().every(isAbout) : false);

// A test for the notes in any view of the base, or null if that cannot be told or is not a certain group of notes.
export function readBase(base) {
  const shared = isEmpty(base?.filters) ? null : base.filters;
  const views = (base?.views ?? []).map((view) => (isEmpty(view?.filters) ? null : view.filters));
  if (shared && isAbout(shared)) return readFilter(shared); // its views only show fewer of them
  if (!views.length || !views.every((view) => view && isAbout(view))) return null;
  const tests = views.map((view) => readFilter(shared ? { and: [shared, view] } : view));
  return tests.includes(null) ? null : some(tests);
}
