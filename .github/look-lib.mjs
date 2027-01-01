// TEMPORARY: shared by the two tours.
/** Text whose contrast with what is behind it is under WCAG AA. Skips text over pictures and gradients. */
export const audit = () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const c = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (s) => { c.clearRect(0, 0, 1, 1); c.fillStyle = '#000'; c.fillStyle = s; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (x) => { const f = x.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const bad = {};
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const el = w.currentNode.parentElement, text = w.currentNode.textContent.trim();
    if (!text || !el || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('svg,script,.sr-only,.maplibregl-map')) continue;
    if (el.closest(':disabled, [aria-disabled=true]')) continue;
    const st = getComputedStyle(el), layers = [];
    let skip = false, solid = false;
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      const b = rgba(s.backgroundColor);
      if (b[3] > 0) layers.push(b);
      if (b[3] > 0.99) { solid = true; break; }
      if (s.backgroundImage !== 'none') { skip = true; break; }
      if (s.position === 'absolute' && e.parentElement?.querySelector('img,.maplibregl-map')) { skip = true; break; }
    }
    if (skip) continue;
    let bg = solid ? layers.pop() : [255, 255, 255, 1];
    while (layers.length) bg = over(layers.pop(), bg);
    const [a, b] = [lum(over(rgba(st.color), bg)), lum(bg)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05), px = parseFloat(st.fontSize);
    if (ratio < (px >= 24 || (px >= 18.6 && +st.fontWeight >= 700) ? 3 : 4.5)) bad[`${ratio.toFixed(1)} «${text.slice(0, 24)}» .${String(el.className).slice(0, 90)}`] = 1;
  }
  return Object.keys(bad).slice(0, 12);
};
