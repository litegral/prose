// ---- Private notes ----
// A locked note stays an .md file, but its text is encrypted with AES-256-GCM. One random key encrypts
// every note, and that key is itself encrypted with the password (PBKDF2). Each note carries a copy of the
// encrypted key, so a note and its password are enough to open it even if the plugin's settings are lost.
const LOCK_ITERATIONS = 600000;

export const LOCK_MIN_PASSWORD = 8;
export const LOCK_MINUTES = 5;
const LOCK_MAX_ITERATIONS = 10000000; // more would only hang the app
const FRONTMATTER = /^---[ \t]*\r?\n(?:(?!---).*\r?\n)*---[ \t]*\r?\n/;
const LOCK_LINE = /^\{"v":\d+,"key":\{.*\}$/;

// A locked note starts with this, after any properties, so a note that only quotes one is not mistaken for it.
// Text that another app or a sync conflict added inside or below still leaves it a locked note.
// Notes locked by 0.18 also have a "prose-lock: 1" property; it goes away when they are next saved.
const LOCKED = /^(?:---[ \t]*\r?\n(?:(?!---).*\r?\n)*---[ \t]*\r?\n)?\s*This note is locked\.[^\r\n]*\r?\n\s*```prose-lock[ \t]*\r?\n[^`]*\{"v":\d+,"key":\{/;

export const isLockedText = (text) => LOCKED.test(text);

export const toBase64 = (bytes) => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary);
};

export const fromBase64 = (text) => {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

export const randomBytes = (size) => crypto.getRandomValues(new Uint8Array(size));
export const importAes = (bytes) => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);

// "label" ties the result to its purpose: opening it under another label fails.
export async function seal(key, bytes, label) {
  const iv = randomBytes(12);
  const additionalData = new TextEncoder().encode(label);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, bytes);
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}

export async function unseal(key, { iv, data }, label) {
  const additionalData = new TextEncoder().encode(label);
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(iv), additionalData }, key, fromBase64(data)));
}

async function passwordKey(password, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// The encrypted key as stored in settings and in every locked note.
export async function wrapKey(id, bytes, password) {
  const salt = randomBytes(16);
  const sealed = await seal(await passwordKey(password, salt, LOCK_ITERATIONS), bytes, `key:${id}`);
  return { id, salt: toBase64(salt), iterations: LOCK_ITERATIONS, ...sealed };
}

// null when the password is wrong.
export async function unwrapKey(wrapped, password) {
  const key = await passwordKey(password, fromBase64(wrapped.salt), wrapped.iterations);
  return unseal(key, wrapped, `key:${wrapped.id}`).catch(() => null);
}

// The encrypted text of a locked note as { key, iv, data }. "others" has further versions left by a sync
// conflict, and "extra" is readable text that something added to the file.
export function parseLocked(text) {
  const versions = [];
  const extra = [];
  let part = 'before';
  for (const line of text.replace(FRONTMATTER, '').split(/\r?\n/)) {
    if (part === 'before') {
      if (/^```prose-lock[ \t]*$/.test(line)) part = 'block';
    } else if (part === 'block') {
      if (/^```[ \t]*$/.test(line)) part = 'after';
      else if (LOCK_LINE.test(line)) versions.push(parseVersion(line));
      else if (line.trim() && !/^(<{7}|\|{7}|={7}|>{7})/.test(line)) extra.push(line);
    } else {
      extra.push(line);
    }
  }
  if (!versions.length) throw new Error('No locked text found');
  const [first, ...others] = versions;
  return { ...first, others: others.filter(({ data }) => data !== first.data), extra: extra.join('\n').trim() };
}

function parseVersion(line) {
  const { v, key, iv, data } = JSON.parse(line);
  if (v !== 1 || !key?.id || !iv || !data) throw new Error('Unknown format');
  if (!(key.iterations > 0 && key.iterations <= LOCK_MAX_ITERATIONS)) throw new Error('Unknown key format');
  return { key, iv, data };
}

export function writeLocked(wrapped, sealed, created) {
  const block = JSON.stringify({ v: 1, key: wrapped, ...sealed });
  return `${created ? `---\n${created}\n---\n` : ''}This note is locked. Open it in Obsidian with the Prose by Litegral plugin and your password. Do not edit the text below.\n\n\`\`\`prose-lock\n${block}\n\`\`\`\n`;
}

// The card's date may come from this property, so it stays readable.
export function createdLine(text) {
  const frontmatter = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  return /^created:[ \t]*["']?[\d\-T:.Z+ ]+["']?[ \t]*$/m.exec(frontmatter)?.[0];
}
