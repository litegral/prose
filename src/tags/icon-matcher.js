const VECTOR_SIZE = 64;
const MIN_ICON_SCORE = 0.4; // below this, the closest icon has little to do with the word

// Finds the icon closest in meaning to a word, offline. Each word has a vector, and words used in
// similar ways have similar vectors. An icon is described by its name and the keywords that Lucide,
// the maker of Obsidian's icons, publishes for it. The data is at the end of this file, with where it is from.
export class IconMatcher {
  constructor(icons, words, vectors) {
    this.tokens = new Map(words.map((word, i) => [word, i]));
    this.scales = new Float32Array(vectors, 0, words.length);
    this.values = new Int8Array(vectors, words.length * 4);
    this.keywords = new Map(); // keyword -> vector
    this.icons = Object.entries(icons).map(([icon, keywords]) => {
      const name = icon.replace(/-/g, ' ');
      const all = [...new Set([name, ...keywords])];
      for (const word of all) if (!this.keywords.has(word)) this.keywords.set(word, this.vector(word));
      return { icon, name, all, extraParts: icon.split('-').length - 1 };
    });
  }

  // Unknown words are split into the longest known pieces; pieces after the first start with "##".
  // If all pieces are only a letter or two, the word is left out: they mean nothing.
  split(word) {
    const pieces = [];
    let longest = 0;
    for (let start = 0, end; start < word.length; start = end) {
      let token;
      for (end = word.length; end > start; end--) {
        token = this.tokens.get((start ? '##' : '') + word.slice(start, end));
        if (token !== undefined) break;
      }
      if (token === undefined) return [];
      pieces.push(token);
      longest = Math.max(longest, end - start);
    }
    return pieces.length === 1 || longest > 2 ? pieces : [];
  }

  vector(text) {
    const sum = new Float32Array(VECTOR_SIZE);
    const words = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u);
    for (const token of words.flatMap((word) => this.split(word))) {
      for (let i = 0; i < VECTOR_SIZE; i++) sum[i] += this.values[token * VECTOR_SIZE + i] * this.scales[token];
    }
    const length = Math.hypot(...sum) || 1;
    return sum.map((value) => value / length);
  }

  find(text) {
    const vector = this.vector(text);
    const scores = new Map();
    for (const [word, other] of this.keywords) {
      let score = 0;
      for (let i = 0; i < VECTOR_SIZE; i++) score += vector[i] * other[i];
      scores.set(word, score);
    }
    let best = null;
    let bestScore = MIN_ICON_SCORE;
    for (const { icon, name, all, extraParts } of this.icons) {
      // The three closest keywords, so that one odd keyword cannot decide; then the name. Simple icons win ties.
      const [a, b = 0, c = 0] = all.map((word) => scores.get(word)).sort((x, y) => y - x);
      const score = 0.35 * a + 0.175 * (b + c) + 0.3 * scores.get(name) - 0.03 * extraParts;
      if (score > bestScore) [best, bestScore] = [icon, score];
    }
    return best;
  }
}
