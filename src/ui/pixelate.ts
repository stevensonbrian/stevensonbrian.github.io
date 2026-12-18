/**
 * A pixel-art version of whatever part of the page is in view, for the transition between
 * the laptop screen and the portfolio. It paints a quick sketch of the visible boxes and
 * text onto a canvas (their real positions, colours, corners and fonts), then shows that
 * sketch at a chosen block size with hard pixel edges. Stepping the block size down
 * (24 → 12 → 6 → 3) and fading the canvas out reveals the real page underneath.
 *
 * Plain 2D canvas drawing: no SVG filters, which some browsers drop on scaled elements.
 */
export interface PixelOverlay {
  /** show the sketch in blocks of `size` CSS px; 0 fades it out to the real page */
  step(size: number): void;
  /** draw these block sizes ahead of time, so later steps cost almost nothing */
  prepare(sizes: number[]): void;
  remove(): void;
}

const TRANSPARENT = /rgba\([^)]*,\s*0\)|transparent/;

/** the last solid colour named in a gradient (backgrounds such as the boarding-pass stub) */
function gradientColour(img: string): string | null {
  const all = img.match(/rgba?\([^)]*\)/g);
  return all ? all[all.length - 1] : null;
}

export function pixelOverlay(root: HTMLElement): PixelOverlay {
  const box = root.getBoundingClientRect();
  const W = Math.max(1, Math.round(root.clientWidth)), H = Math.max(1, Math.round(root.clientHeight));
  const sketch = document.createElement('canvas');
  sketch.width = W; sketch.height = H;
  const g = sketch.getContext('2d')!;
  const rs = getComputedStyle(root);
  g.fillStyle = rs.backgroundColor || '#eef0f3';
  g.fillRect(0, 0, W, H);

  const inView = (r: DOMRect) => r.width > 0 && r.height > 0 && r.bottom > box.top && r.top < box.top + H && r.right > box.left && r.left < box.left + W;
  const range = document.createRange();
  const texts: { n: Text; cs: CSSStyleDeclaration; svg: boolean }[] = [];
  // boxes in document order (close enough to paint order here); whole subtrees that are out
  // of view (most of the page, below the fold) are skipped, so this stays quick
  const visit = (el: Element) => {
    for (const child of el.children) {
      if (child instanceof HTMLCanvasElement || child instanceof HTMLScriptElement) continue;
      const r = child.getBoundingClientRect();
      if (!inView(r)) continue;
      const cs = getComputedStyle(child);
      if (cs.display === 'none') continue;
      // (opacity is ignored: cards waiting for their scroll-reveal are drawn as they will look)
      if (cs.visibility !== 'hidden') {
        let fill = TRANSPARENT.test(cs.backgroundColor) ? null : cs.backgroundColor;
        if (!fill && cs.backgroundImage !== 'none') fill = gradientColour(cs.backgroundImage);
        if (child instanceof SVGCircleElement) fill = cs.fill !== 'none' ? cs.fill : cs.stroke;
        if (fill) {
          const cap = (v: string) => Math.min(parseFloat(v) || 0, r.width / 2, r.height / 2);
          g.fillStyle = fill;
          g.beginPath();
          g.roundRect(r.left - box.left, r.top - box.top, r.width, r.height,
            [cap(cs.borderTopLeftRadius), cap(cs.borderTopRightRadius), cap(cs.borderBottomRightRadius), cap(cs.borderBottomLeftRadius)]);
          g.fill();
        }
        for (const n of child.childNodes) if (n.nodeType === 3 && n.textContent!.trim()) texts.push({ n: n as Text, cs, svg: child instanceof SVGElement });
      }
      visit(child);
    }
  };
  visit(root);
  // text on top: real glyphs for one-line runs, soft bars for wrapped ones (both blur into blocks)
  for (const { n, cs, svg } of texts) {
    const text = n.textContent!.replace(/\s+/g, ' ').trim();
    range.selectNodeContents(n);
    const rects = [...range.getClientRects()].filter(inView);
    if (!rects.length) continue;
    g.fillStyle = svg ? cs.fill : cs.color;
    // the same font, size and letter spacing as the page, sat on the page's own baseline: a text
    // run's box spans the font's ascent + descent, so the baseline is that far down it
    g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const ls = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = ls;
    g.textBaseline = 'alphabetic';
    const shown = cs.textTransform === 'uppercase' ? text.toUpperCase() : text;
    const fm = g.measureText(shown);
    const asc = fm.fontBoundingBoxAscent, desc = fm.fontBoundingBoxDescent;
    const baseline = (r: DOMRect) => r.top - box.top + (asc && desc ? r.height * asc / (asc + desc) : r.height * 0.78);
    if (rects.length === 1) {
      const r = rects[0];
      // letter spacing leaves a trailing gap after the last letter that the page's box doesn't count
      g.fillText(shown, r.left - box.left, baseline(r), r.width + (parseFloat(ls) || 0) + 2);
    } else {
      // wrapped: soft bars over the x-height of each line
      const xh = (parseFloat(cs.fontSize) || 16) * 0.52;
      g.globalAlpha = 0.55;
      for (const r of rects) g.fillRect(r.left - box.left, baseline(r) - xh, r.width, xh);
      g.globalAlpha = 1;
    }
    if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  }

  // the visible layer: a small canvas stretched over the page with hard pixel edges
  const view = document.createElement('canvas');
  view.className = 'pf-pixels';
  view.setAttribute('aria-hidden', 'true');
  Object.assign(view.style, { top: `${root.scrollTop}px`, width: `${W}px`, height: `${H}px` });
  root.appendChild(view);
  const v = view.getContext('2d')!;
  let current = -1;
  // each block size is averaged down once and kept, so stepping during an animation is only a
  // copy of a tiny canvas (no stall mid-way through the motion)
  let half: HTMLCanvasElement | null = null;
  const cache = new Map<number, HTMLCanvasElement>();
  const small = (size: number) => {
    let c = cache.get(size);
    if (c) return c;
    if (!half) {
      // average the sketch down in two hops so each block takes the mean colour under it
      half = document.createElement('canvas');
      half.width = Math.ceil(W / 2); half.height = Math.ceil(H / 2);
      const m = half.getContext('2d')!;
      m.imageSmoothingEnabled = true; m.imageSmoothingQuality = 'high';
      m.drawImage(sketch, 0, 0, half.width, half.height);
    }
    c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(W / size)); c.height = Math.max(1, Math.ceil(H / size));
    const s2 = c.getContext('2d')!;
    s2.imageSmoothingEnabled = true; s2.imageSmoothingQuality = 'high';
    s2.drawImage(size >= 2 ? half : sketch, 0, 0, c.width, c.height);
    cache.set(size, c);
    return c;
  };
  return {
    prepare(sizes) { for (const z of sizes) if (z > 0) small(z); },
    step(size) {
      if (size === current) return;
      current = size;
      if (!size) { view.classList.add('gone'); return; }
      view.classList.remove('gone');
      const c = small(size);
      view.width = c.width; view.height = c.height;
      v.drawImage(c, 0, 0);
    },
    remove() { view.remove(); },
  };
}
