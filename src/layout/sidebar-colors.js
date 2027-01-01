import { Component } from 'obsidian';

const OWN_COLORS = 'litegral-sidebar-colors'; // body class
const READABLE = 2; // contrast; the faintest text of a working theme is above it

// Feature: a few themes put a dark sidebar next to a light page. The page's text colors cannot be read there,
// so styles.css uses the theme's colors for its file list instead.
export class SidebarColors extends Component {
  constructor(plugin) {
    super();
    this.workspace = plugin.app.workspace;
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    this.workspace.onLayoutReady(() => this.update());
    this.registerEvent(this.workspace.on('css-change', () => this.update()));
    this.register(() => document.body.removeClass(OWN_COLORS));
  }

  update() {
    const [text, rows, back] = lightness(['--text-normal', '--nav-item-color', '--background-secondary']);
    document.body.toggleClass(OWN_COLORS, contrast(text, back) < READABLE && contrast(rows, back) > contrast(text, back));
  }
}

// How light each CSS variable's color is, from 0 to 1. A canvas reads every way to write a color.
function lightness(names) {
  const probe = document.body.createDiv();
  const canvas = createEl('canvas', { attr: { width: 1, height: 1 } }).getContext('2d', { willReadFrequently: true });
  const values = names.map((name) => {
    probe.style.color = `var(${name})`;
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = getComputedStyle(probe).color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) => (v / 255) ** 2.2);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  });
  probe.remove();
  return values;
}

function contrast(a, b) {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
