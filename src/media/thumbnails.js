import { loadPdfJs } from 'obsidian';

const WIDTH = 640; // enough for a wide column on a sharp screen
const AT_ONCE = 4;
const PAGE_WIDTH = 440;
const PDF_LIMIT = 60e6; // bytes; larger files keep their icon
const PDF_TIME = 8000; // ms for one page, so a very heavy one does not hold up the rest

// Small copies of images, so a page of large photos scrolls smoothly. They are kept in memory only.
export class Thumbnails {
  constructor(app) {
    this.app = app;
    this.known = new Map(); // path and time -> promise of { src, ratio }, or null if it cannot be shown
    this.waiting = [];
    this.busy = 0;
    this.pages = Promise.resolve();
  }

  get(file) {
    const key = `${file.path}|${file.stat.mtime}`;
    if (!this.known.has(key)) this.known.set(key, this.queue(() => this.make(file).catch(() => null)));
    return this.known.get(key);
  }

  // The first page of a PDF, as { src, count }, or null. One at a time, and only if it is still wanted when its turn comes.
  page(file, isWanted) {
    const key = `${file.path}|${file.stat.mtime}`;
    if (!this.known.has(key)) {
      this.pages = this.pages.then(async () => {
        if (isWanted()) return this.makePage(file).catch(() => null);
        this.known.delete(key);
        return null;
      });
      this.known.set(key, this.pages);
    }
    return this.known.get(key);
  }

  async makePage(file) {
    if (file.stat.size > PDF_LIMIT) return null;
    const pdfjs = await loadPdfJs();
    const loading = pdfjs.getDocument({ data: new Uint8Array(await this.app.vault.readBinary(file)), isEvalSupported: false });
    let drawing;
    const late = window.setTimeout(() => {
      drawing?.cancel();
      loading.destroy();
    }, PDF_TIME);
    try {
      const pdf = await loading.promise;
      const page = await pdf.getPage(1);
      const viewport = page.getViewport({ scale: PAGE_WIDTH / page.getViewport({ scale: 1 }).width });
      const canvas = createEl('canvas');
      canvas.width = PAGE_WIDTH;
      canvas.height = Math.min(Math.ceil(viewport.height), PAGE_WIDTH * 2); // only the top is seen
      drawing = page.render({ canvasContext: canvas.getContext('2d'), viewport });
      await drawing.promise;
      const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/webp', 0.86); });
      return blob && { src: URL.createObjectURL(blob), count: pdf.numPages };
    } finally {
      window.clearTimeout(late);
      loading.destroy();
    }
  }

  queue(task) {
    return new Promise((resolve) => {
      this.waiting.push(async () => resolve(await task()));
      this.next();
    });
  }

  async next() {
    if (this.busy >= AT_ONCE || !this.waiting.length) return;
    this.busy++;
    try {
      await this.waiting.shift()();
    } finally {
      this.busy--;
      this.next();
    }
  }

  async make(file) {
    if (file.extension.toLowerCase() === 'svg') return this.original(file);
    const image = await createImageBitmap(new Blob([await this.app.vault.readBinary(file)]));
    const { width, height } = image;
    try {
      const scale = Math.min(1, WIDTH / width);
      if (scale === 1 && width * height < 1e6 && file.extension.toLowerCase() !== 'gif') return { src: this.app.vault.getResourcePath(file), ratio: width / height };
      const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.86 });
      return { src: URL.createObjectURL(blob), ratio: width / height };
    } finally {
      image.close();
    }
  }

  original(file) {
    const src = this.app.vault.getResourcePath(file);
    return new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve({ src, ratio: image.naturalWidth / image.naturalHeight || 1 });
      image.onerror = () => resolve(null);
      image.src = src;
    });
  }

  clear() {
    this.waiting.length = 0;
    for (const made of this.known.values()) made.then((image) => { if (image?.src.startsWith('blob:')) URL.revokeObjectURL(image.src); });
    this.known.clear();
  }
}

// Puts the image itself on the clipboard. Apps can only be counted on to accept PNG.
export async function copyImage(app, file) {
  // From the file itself: a picture from the vault's own address may be shown, but not copied out of a canvas.
  const type = file.extension.toLowerCase() === 'svg' ? 'image/svg+xml' : '';
  const src = URL.createObjectURL(new Blob([await app.vault.readBinary(file)], { type }));
  const canvas = createEl('canvas');
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    canvas.width = image.naturalWidth || 1024;
    canvas.height = image.naturalHeight || 1024;
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(src);
  }
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
  if (!blob) throw new Error('This image cannot be copied');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}
