import { Component } from 'obsidian';

const FLOATING = 'litegral-page-floats'; // body class
const SIZES = ['--litegral-page-right', '--litegral-page-bottom', '--litegral-page-corner'];

// Feature: in some themes the page does not reach the window's edge. The word count, which is pinned to the window's
// corner, would then lie across the page's edge, so styles.css moves it into the corner of the page.
export class StatusCorner extends Component {
  constructor(plugin) {
    super();
    this.workspace = plugin.app.workspace;
    this.page = null; // the one whose size is watched
  }

  onload() {
    if (document.body.hasClass('is-mobile')) return;
    // A theme may move the page a moment after it was chosen.
    this.sizes = new ResizeObserver(() => this.update());
    this.workspace.onLayoutReady(() => this.update());
    for (const event of ['css-change', 'layout-change', 'resize']) this.registerEvent(this.workspace.on(event, () => this.update()));
    this.register(() => {
      this.sizes.disconnect();
      this.page = null;
      this.place(null);
    });
  }

  update() {
    const bar = document.querySelector('.app-container > .status-bar');
    const pages = [...document.querySelectorAll('.mod-root .workspace-tab-container')].filter((el) => el.offsetParent);
    if (!bar || !pages.length || getComputedStyle(bar).position !== 'fixed') return this.place(null);
    // The page nearest to the window's corner.
    const reach = (el) => { const box = el.getBoundingClientRect(); return box.right + box.bottom; };
    const page = pages.reduce((best, el) => (reach(el) > reach(best) ? el : best));
    if (page !== this.page) {
      this.sizes.disconnect();
      this.sizes.observe(page);
      this.page = page;
    }
    const box = page.getBoundingClientRect();
    const right = window.innerWidth - box.right;
    const bottom = window.innerHeight - box.bottom;
    // A larger gap is the right sidebar, or a strip the theme made for the status bar.
    const fits = bottom > 0 && bottom < bar.offsetHeight && right >= 0 && right < bar.offsetHeight;
    this.place(fits ? [`${right}px`, `${bottom}px`, getComputedStyle(page).borderEndEndRadius] : null);
  }

  place(values) {
    document.body.toggleClass(FLOATING, !!values);
    SIZES.forEach((name, i) => (values ? document.body.style.setProperty(name, values[i]) : document.body.style.removeProperty(name)));
  }
}
