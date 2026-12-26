/**
 * The readability checks behind `pnpm ui:audit` (harness stories) and
 * `pnpm ui:audit:live` (the running app). One implementation, two runners.
 * The improvement loop that grows this file is in CLAUDE.md, "UI readability
 * gate". Each check's comment says what it guards and, where it came from a
 * miss, what slipped through first.
 *
 * Page checks also measure every open popover, list, menu or dialog that
 * portals out of a story into <body>.
 *
 * Checks:
 *   contrast      text against the real background it sits on (WCAG 1.4.3);
 *                 over a picture, against the pixels under each line
 *   icon          a control whose only label is an icon: the icon 3:1 against
 *                 what is behind it (WCAG 1.4.11)
 *   picture missing  a picture of ours (img, video, CSS background) that
 *                 never arrives, so nothing on it is measured as it shows
 *   placeholder   placeholder text, 4.5:1
 *   cut off       text a box that hides overflow cuts at its edge or below a
 *                 fixed height, with no ellipsis or clamp to say so
 *   spills out    a button or chip whose words run past its own sides
 *   squeezed      an icon, or a badge meant to be as wide as it is high,
 *                 that a row or a touch rule pressed out of shape
 *   typed text    what people type, against the field's fill
 *   field edge    text fields' outline or fill (or the row line a bare search
 *                 box sits on), 3:1 (WCAG 1.4.11)
 *   target        44px touch targets, 24px for a mouse, list and menu rows
 *                 included; links inside a sentence exempt
 *   keyboard      a role=button (link, checkbox...) that Tab can reach
 *                 (WCAG 2.1.1)
 *   overflow      content wider than the screen, measured with the hub's
 *                 html/body clamp lifted (the clamp hides it, it doesn't fix it)
 *   focus         every control shows a visible change on keyboard focus
 *                 (WCAG 2.4.7), and a ring is not faint (under 3:1); a shape
 *                 inside an SVG shows it in what it draws
 *   colour only   links in running text need a cue besides colour, and a
 *                 chosen toggle, tab or chip must differ from its siblings by
 *                 more than colour (WCAG 1.4.1)
 *   main thread   no endless animation the compositor cannot run (typing lag)
 *   placement     a control its CSS places absolutely, knocked into the flow
 *                 on phones by the hub's touch rule (.no-touch-extend fixes it)
 *   covered       a pinned control (fixed, or sticky while stuck) with another
 *                 pinned element on its middle or an end, so a tap there misses
 *   floating      on a phone, a small pinned thing (a round button, a ring)
 *                 over words in the page's flow while someone reads down
 *   not shown     words in a section that never faded in, so nothing above
 *                 measured them
 *   keys taken    a control inside another (a button on a pressable row, a
 *                 link in an open dialog) whose Enter, or Space on a button
 *                 or tick box, the outer one cancels, so the inner control
 *                 can't be pressed from the keyboard
 *   reading order on a narrow screen, two controls (or two passages of prose)
 *                 in one flex or grid box that CSS shows in the opposite
 *                 order to the page's (WCAG 1.3.2, 2.4.3)
 */

/** Installs window.__audit in the page: colour maths and the page-side checks. */
export function installAuditLib() {
  if (window.__audit) return;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const cache = new Map();
  // Let the browser convert any colour syntax (rgb, oklab, oklch, color(),
  // hex) by painting it on a 1px canvas and reading the pixel back. Miss that
  // taught this: Tailwind 4 gradients are oklab, which an rgb() regex skipped,
  // so dark pages measured as white.
  const parse = (c) => {
    if (!c || c === "transparent" || c === "none") return null;
    if (cache.has(c)) return cache.get(c);
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "rgba(0,0,0,0)";
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    const out = d[3] === 0 ? null : { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    cache.set(c, out);
    return out;
  };
  const COLOUR_RE = /(rgba?|oklab|oklch|lab|lch|hsla?|color)\([^()]*\)|#[0-9a-fA-F]{3,8}/;
  const firstColour = (s) => {
    if (!s || s === "none") return null;
    const m = s.match(COLOUR_RE);
    return m ? parse(m[0]) : null;
  };
  const blend = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
    a: 1,
  });
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const WHITE = { r: 255, g: 255, b: 255, a: 1 };
  const CLEAR = { r: 0, g: 0, b: 0, a: 0 };

  // Commas outside brackets: "linear-gradient(...), radial-gradient(...)".
  const splitTop = (s) => {
    const out = [];
    let depth = 0;
    let from = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "(") depth += 1;
      else if (s[i] === ")") depth -= 1;
      else if (s[i] === "," && depth === 0) {
        out.push(s.slice(from, i).trim());
        from = i + 1;
      }
    }
    out.push(s.slice(from).trim());
    return out.filter(Boolean);
  };
  const STOP_RE = new RegExp(`^(?:${COLOUR_RE.source})`);
  // Text that is only emoji: pictographs shown as emoji by default or by
  // U+FE0F, with their joiners, skin tones and flag tags. A lone ★ or © is
  // text and keeps being measured.
  const EMOJI_ONLY = /^(?:\s|\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|[\u200D\uFE0F\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}])+$/u;
  const px = (v, size) => (v.endsWith("%") ? (parseFloat(v) / 100) * size : parseFloat(v));
  const PLACE = { left: "0%", top: "0%", center: "50%", right: "100%", bottom: "100%" };
  /**
   * The colour a linear or radial gradient paints at (x, y) in its box, so
   * words are measured against the part of the gradient they sit on. The
   * browser mixes the two stops either side (color-mix, in the gradient's own
   * space: Tailwind's are oklab). A url() image is unknown (null); a conic
   * gradient gives its first colour.
   */
  const gradientAt = (img, box, x, y) => {
    const m = img.match(/^(repeating-)?(linear|radial)-gradient\((.*)\)$/s);
    if (!m) return img.startsWith("url(") ? null : firstColour(img);
    const args = splitTop(m[3]);
    const head = args.length && !STOP_RE.test(args[0]) ? args.shift() : "";
    const space = (head.match(/\bin ([a-z-]+(?: [a-z]+ hue)?)/) || [null, "srgb"])[1];
    const shape = head.replace(/\bin [a-z-]+(?: [a-z]+ hue)?/, "");
    const { width: w, height: h } = box;
    const [bx, by] = [x - box.left, y - box.top];
    let ray; // the gradient's length in px
    let t; // where the point falls along it, 0 to 1
    if (m[2] === "linear") {
      let [dx, dy] = [0, 1];
      const turn = shape.match(/(-?[\d.]+)(deg|grad|rad|turn)/);
      const to = shape.match(/\bto ((?:top|bottom|left|right)(?: (?:top|bottom|left|right))?)/);
      if (turn) {
        const a = (parseFloat(turn[1]) * { deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 }[turn[2]] * Math.PI) / 180;
        [dx, dy] = [Math.sin(a), -Math.cos(a)];
      } else if (to) {
        const sx = /right/.test(to[1]) ? 1 : /left/.test(to[1]) ? -1 : 0;
        const sy = /bottom/.test(to[1]) ? 1 : /top/.test(to[1]) ? -1 : 0;
        // Toward a corner, the line runs square to the other diagonal.
        [dx, dy] = sx && sy ? [sx * h, sy * w] : [sx, sy];
        const n = Math.hypot(dx, dy);
        [dx, dy] = [dx / n, dy / n];
      }
      ray = Math.abs(w * dx) + Math.abs(h * dy);
      t = ((bx - w / 2) * dx + (by - h / 2) * dy) / ray + 0.5;
    } else {
      const at = shape.match(/\bat (\S+)(?: (\S+))?/);
      let [ax, ay] = at ? [at[1], at[2] || "center"] : ["center", "center"];
      if (/^(top|bottom)$/.test(ax) || /^(left|right)$/.test(ay)) [ax, ay] = [ay, ax];
      const [cx, cy] = [px(PLACE[ax] || ax, w), px(PLACE[ay] || ay, h)];
      const size = shape.replace(/\bat .*/, "");
      const lengths = size.match(/-?[\d.]+(?:px|%)/g) || [];
      const circle = /\bcircle\b/.test(size) || lengths.length === 1;
      let rx;
      let ry;
      if (lengths.length) {
        rx = px(lengths[0], w);
        ry = circle ? rx : px(lengths[1], h);
      } else {
        // closest-side, farthest-side, closest-corner, or farthest-corner (the default)
        const near = /closest/.test(size);
        const corner = !/side/.test(size);
        const fx = near ? Math.min(cx, w - cx) : Math.max(cx, w - cx);
        const fy = near ? Math.min(cy, h - cy) : Math.max(cy, h - cy);
        if (circle) rx = ry = corner ? Math.hypot(fx, fy) : near ? Math.min(fx, fy) : Math.max(fx, fy);
        else [rx, ry] = corner ? [fx * Math.SQRT2, fy * Math.SQRT2] : [fx, fy];
      }
      ray = rx;
      t = ry > 0 ? Math.hypot((bx - cx) / rx, (by - cy) / ry) : Infinity;
    }
    if (!(ray > 0)) return firstColour(img);
    // Stops: a colour and up to two places. A bare place is a midpoint hint,
    // read here as halfway.
    const stops = [];
    for (const arg of args) {
      const c = arg.match(STOP_RE);
      if (!c) continue;
      const places = arg.slice(c[0].length).trim().split(/\s+/).filter(Boolean);
      for (const p of places.length ? places : [null]) stops.push({ c: c[0], at: p === null ? null : px(p, ray) / ray });
    }
    if (!stops.length) return null;
    // Places never step back, and unplaced stops share the room between their neighbours.
    stops[0].at ??= 0;
    stops[stops.length - 1].at ??= 1;
    let floor = -Infinity;
    for (const s of stops) if (s.at !== null) floor = s.at = Math.max(s.at, floor);
    for (let i = 1; i < stops.length; i++) {
      if (stops[i].at !== null) continue;
      let j = i;
      while (stops[j].at === null) j += 1;
      for (let k = i; k < j; k++) stops[k].at = stops[i - 1].at + ((stops[j].at - stops[i - 1].at) * (k - i + 1)) / (j - i + 1);
    }
    const [first, last] = [stops[0].at, stops[stops.length - 1].at];
    if (m[1] && last > first) t = first + ((((t - first) % (last - first)) + (last - first)) % (last - first));
    if (!(t > first)) return parse(stops[0].c) || CLEAR;
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1], stops[i]];
      if (t > b.at) continue;
      const f = b.at > a.at ? (t - a.at) / (b.at - a.at) : 1;
      return parse(`color-mix(in ${space}, ${a.c} ${((1 - f) * 100).toFixed(3)}%, ${b.c})`) || CLEAR;
    }
    return parse(stops[stops.length - 1].c) || CLEAR;
  };

  const zOf = (cs) => parseInt(cs.zIndex, 10) || 0;
  /**
   * The siblings of n that paint under it and cover the whole text box: an
   * absolutely placed backdrop, a crossfading sky. Topmost first. Only the
   * sibling itself counts, never its children, so a drifting particle never
   * lands under a word by chance.
   */
  const layersUnder = (n, box) => {
    const p = n.parentElement;
    if (!p) return [];
    const kids = [...p.children];
    const at = kids.indexOf(n);
    const zn = zOf(getComputedStyle(n));
    const out = [];
    kids.forEach((s, i) => {
      if (i === at) return;
      const cs = getComputedStyle(s);
      if ((cs.position !== "absolute" && cs.position !== "fixed") || cs.display === "none" || cs.visibility === "hidden") return;
      const z = zOf(cs);
      if (i < at ? z > zn : z >= zn) return; // painted over n
      const r = s.getBoundingClientRect();
      if (r.left > box.left + 1 || r.top > box.top + 1 || r.right < box.right - 1 || r.bottom < box.bottom - 1) return;
      out.push({ s, z, i, opacity: Number(cs.opacity) });
    });
    return out.sort((a, b) => b.z - a.z || b.i - a.i);
  };

  /**
   * What is painted behind el, at its centre: each ancestor's background and
   * the layers laid under each one, down to the first opaque paint, with
   * gradients read where el sits on them. Miss that taught this: the season
   * wheel's skies sit beside its words, not around them, and a gradient
   * counted as its first colour, so the wheel's story measured white on white
   * (33 false findings) and /seasons measured the FALL label against the
   * page's darkest green instead of the lighter sky under it (2026-10-20).
   */
  const bgOf = (el) => {
    const box = el.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    const layers = [];
    // Pushes what n paints at the point, topmost first; true once opaque.
    const paint = (n, opacity) => {
      const cs = getComputedStyle(n);
      if (cs.backgroundClip === "text") return false; // gradient words, not a backdrop
      const own = cs.backgroundImage && cs.backgroundImage !== "none"
        ? splitTop(cs.backgroundImage).map((img) => gradientAt(img, n.getBoundingClientRect(), x, y))
        : [];
      own.push(parse(cs.backgroundColor));
      for (const c of own) {
        if (!c || c.a * opacity <= 0) continue;
        layers.push({ ...c, a: c.a * opacity });
        if (c.a * opacity >= 0.99) return true;
      }
      return false;
    };
    walk: for (let n = el; n; n = n.parentElement) {
      if (paint(n, 1)) break;
      for (const l of layersUnder(n, box)) if (paint(l.s, l.opacity)) break walk;
    }
    let out = WHITE;
    for (let i = layers.length - 1; i >= 0; i--) out = blend(layers[i], out);
    return out;
  };
  /**
   * Is a picture behind el, before any solid paint? A url() background, or an
   * img, video, canvas or picture laid under the words. Colour maths can't
   * read a photo, so those words are measured from the screen instead
   * (sampleOverPictures). Miss that taught this: all seven CORE banners went
   * live at 1.5 to 2.6:1, white words straight on photos, and the check
   * measured them against the colour behind the photo (2026-12-23).
   */
  const PICTURE = new Set(["IMG", "VIDEO", "CANVAS", "IFRAME", "image"]);
  const hasUrl = (cs) => cs.backgroundClip !== "text" && /url\(/.test(cs.backgroundImage || "");
  /**
   * Every picture on the page, found once per audit: img, video, canvas,
   * iframe, an SVG <image>, and any element (or its ::before or ::after) with
   * a url() background. A backdrop pinned to the screen (at least half of it
   * each way, and not in a window) counts at every height, since scrolling
   * brings any words over it. A smaller pinned picture, a floating badge,
   * counts only for words pinned with it: the page's words pass under it.
   * Miss that taught this: the self-test's floating photo was read as
   * behind a cross it floated over (first run, 2026-12-23).
   */
  let pictures = [];
  const collectPictures = () => {
    const out = [];
    for (const n of [document.body, ...document.body.querySelectorAll("*")]) {
      if (!PICTURE.has(n.tagName)) {
        const cs = getComputedStyle(n);
        if (!hasUrl(cs) && !hasUrl(getComputedStyle(n, "::before")) && !hasUrl(getComputedStyle(n, "::after"))) continue;
      }
      const box = n.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) continue;
      const cs = getComputedStyle(n);
      if (cs.visibility === "hidden" || opacityOf(n) < 0.05) continue;
      const layer = pinnedBy(n);
      const backdrop = !!layer && box.width >= innerWidth / 2 && box.height >= innerHeight / 2 && !n.closest("[role=dialog], [role=alertdialog], [aria-modal='true']");
      out.push({ node: n, box, layer, backdrop });
    }
    return out;
  };
  const crosses = (a, b, backdrop) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && (backdrop || Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1);
  /**
   * Is a picture behind these lines of el's, with no solid paint between? A
   * picture counts when it crosses a line, and the words reach the element
   * that is or holds it before reaching anything opaque: their own fill, an
   * ancestor's, or a solid layer laid under them.
   *
   * Miss that taught the rest: only pictures in an absolutely placed sibling
   * counted, so words over a picture in the page's flow passed on the colour
   * behind it: /community's hero is an absolute <img> inside a <picture>
   * (14px label, about 2.9:1 on phones), and Season2 and Opportunity pull
   * words over ordinary images (review of PR 283, 2026-12-23).
   */
  const pictureBehind = (el, lines) => {
    let own;
    const hits = pictures.filter((p) => lines.some((l) => crosses(l, p.box, p.backdrop))
      && (!p.layer || p.backdrop || p.layer === (own ??= pinnedBy(el))));
    if (!hits.length) return false;
    const box = el.getBoundingClientRect();
    for (let n = el; n; n = n.parentElement) {
      // A picture inside n paints above n's own fill, so this comes first.
      if (hits.some((p) => n === p.node || n.contains(p.node))) return true;
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a >= 0.99) return false;
      for (const l of layersUnder(n, box)) {
        if (hits.some((p) => l.s === p.node || l.s.contains(p.node))) return true;
        const lc = parse(getComputedStyle(l.s).backgroundColor);
        if (lc && lc.a * l.opacity >= 0.99) return false;
      }
    }
    return false;
  };
  let overPictures = [];
  /**
   * Each line of el's own words, where it is on the screen now. A line whose
   * middle lies outside a box that hides its overflow (hidden or clip, not a
   * box that scrolls) is never seen, and comes back marked clipped: kept in
   * the list so the lines keep their numbers, and never measured. Miss that
   * taught this: a blog card's excerpt is line-clamped to two lines, and on a
   * phone, where the cards stack, its hidden third and fourth lines lay on
   * the next card's picture: 1.69:1 for words nobody can see (2026-12-24).
   */
  const linesNow = (el) => {
    let [top, bottom, left, right] = [-Infinity, Infinity, -Infinity, Infinity];
    const hides = (v) => v === "hidden" || v === "clip";
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (!hides(cs.overflowY) && !hides(cs.overflowX)) continue;
      const b = n.getBoundingClientRect();
      if (hides(cs.overflowY)) [top, bottom] = [Math.max(top, b.top), Math.min(bottom, b.bottom)];
      if (hides(cs.overflowX)) [left, right] = [Math.max(left, b.left), Math.min(right, b.right)];
    }
    const lines = [];
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width <= 1 || r.height <= 1) continue;
        const [y, x] = [(r.top + r.bottom) / 2, (r.left + r.right) / 2];
        lines.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height, clipped: y < top || y > bottom || x < left || x > right });
      }
    }
    return lines;
  };

  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
  };
  const opacityOf = (el) => {
    let o = 1;
    for (let n = el; n && n !== document.body; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return o;
  };
  const label = (el) =>
    (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || el.getAttribute("title") || el.tagName)
      .trim().replace(/\s+/g, " ").slice(0, 60);
  /** Does the control show words? Screen-reader-only text and text drawn in an SVG don't count. */
  const shownWords = (ctl) => {
    const walker = document.createTreeWalker(ctl, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const p = t.parentElement;
      if (!t.textContent.trim() || !p || p.closest("svg") || !visible(p)) continue;
      const b = p.getBoundingClientRect();
      if (b.width > 2 || b.height > 2) return true;
    }
    return false;
  };
  const SHAPES = "path, circle, rect, line, polyline, polygon, ellipse, text, use";
  /** The colour of the stroke or fill an SVG draws that stands out most against `under`. */
  const inkOf = (svg, under) => {
    let best = null;
    let most = 0;
    for (const s of svg.querySelectorAll(SHAPES)) {
      const cs = getComputedStyle(s);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      for (const [paint, alpha, drawn] of [[cs.stroke, cs.strokeOpacity, parseFloat(cs.strokeWidth) > 0], [cs.fill, cs.fillOpacity, true]]) {
        if (!drawn || !paint || paint === "none") continue;
        const c = parse(paint);
        if (!c) continue;
        const col = { ...c, a: c.a * Number(alpha) * Number(cs.opacity) };
        const r = col.a > 0 ? ratio(blend(col, under), under) : 0;
        if (r > most) [most, best] = [r, col];
      }
    }
    return best;
  };
  // "In a sentence": an inline link with real words beside it in the same
  // parent. Miss that taught this: a button wrapped in a link, under a card's
  // heading, counted as a sentence link because the card had other text.
  const inSentence = (el) => {
    if (getComputedStyle(el).display !== "inline" || !el.parentElement) return false;
    return [...el.parentElement.childNodes].some((n) => n !== el && n.nodeType === 3 && n.textContent.trim().length > 1);
  };

  // Layers that portal into <body>: popovers, menus and Select lists (Radix
  // popper wrappers and item-aligned Select lists) and dialogs.
  const PORTALED = "[data-radix-popper-content-wrapper], [role=listbox], [role=menu], [role=dialog], [role=alertdialog]";

  /**
   * Every page-side check, on the root and on each open layer portaled out of
   * it. Returns failure strings. Miss that taught this (2026-10-21): an open
   * popover renders into <body>, outside a story's root, so no story ever
   * measured one; the bioregion picker's list hid a 1.8:1 Suggest button and
   * 2:1 realm notes on its highlighted row.
   */
  function auditPage(rootSel) {
    overPictures = [];
    document.querySelectorAll("[data-audit-pix], [data-audit-pix-icon]").forEach((n) => { n.removeAttribute("data-audit-pix"); n.removeAttribute("data-audit-pix-icon"); });
    pictures = collectPictures();
    const root = document.querySelector(rootSel) || document.body;
    const layers = [...document.querySelectorAll(PORTALED)].filter((el) => !root.contains(el) && visible(el));
    const outermost = layers.filter((el) => !layers.some((other) => other !== el && other.contains(el)));
    return [...[root, ...outermost].flatMap(auditRoot), ...stickyHolds(root)];
  }

  /**
   * Stays in view: something meant to stay in view (position: sticky) that
   * can't. (a) Its nearest box that clips or scrolls never scrolls, so it
   * moves away with the page. (b) It holds to the screen while taller than the
   * room it has there, so its own foot is out of reach until the page ends.
   * Read from styles and sizes, without scrolling. Miss that taught this: an
   * unlayered `html, body { overflow-x: hidden }` made body a scroll box that
   * never scrolls, and eleven sticky places on the site, the header among
   * them, scrolled away from April to December 2026 with nothing to say so.
   */
  function stickyHolds(root) {
    const out = [];
    const html = document.documentElement;
    // While a modal window is open the page under it is locked on purpose
    // (its scroll lock sets body's overflow), and nothing there is read.
    // Miss that taught this: /profile's welcome window made its filters and
    // settings rail read as unable to hold (probe, 2026-12-25).
    const modalOpen = document.body.hasAttribute("data-scroll-locked") ||
      [...document.querySelectorAll("[role='dialog'][aria-modal='true'], [role='alertdialog']")].some((d) => visible(d));
    if (modalOpen) return out;
    const scrolls = (v) => v !== "visible" && v !== "clip";
    // Body's overflow goes to the screen, not to body, while html's is visible.
    const bodyIsBox = scrolls(getComputedStyle(html).overflowX) || scrolls(getComputedStyle(html).overflowY);
    const describe = (el) => el === document.body ? "body" : `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${[...el.classList].slice(0, 4).map((c) => "." + c).join("")}`;
    for (const el of root.querySelectorAll("*")) {
      const cs = getComputedStyle(el);
      if (cs.position !== "sticky" || !visible(el)) continue;
      if (cs.top === "auto" && cs.bottom === "auto") continue;
      if (el.closest("[role='dialog'], [aria-modal='true'], [data-sonner-toaster]")) continue;
      let box = el.parentElement;
      for (; box && box !== html; box = box.parentElement) {
        if (box === document.body && !bodyIsBox) continue;
        const bs = getComputedStyle(box);
        if (scrolls(bs.overflowX) || scrolls(bs.overflowY)) break;
      }
      const who = `"${label(el)}"`;
      if (box && box !== html) {
        if (box.scrollHeight > box.clientHeight + 1) continue; // it holds inside a box that scrolls
        const bs = getComputedStyle(box);
        out.push(`stays in view: ${who} is sticky, but ${describe(box)} (overflow-x: ${bs.overflowX}, overflow-y: ${bs.overflowY}) is a box that never scrolls, so it moves away with the page`);
        continue;
      }
      const inset = cs.top !== "auto" ? parseFloat(cs.top) : parseFloat(cs.bottom);
      const height = el.getBoundingClientRect().height;
      if (inset + height > innerHeight + 1) {
        out.push(`stays in view: ${who} holds to the screen but is ${Math.round(height)}px tall with ${Math.round(inset)}px kept ${cs.top !== "auto" ? "above" : "below"} it on a ${innerHeight}px screen, so its foot is out of reach until the page ends`);
      }
    }
    return out;
  }

  function auditRoot(root) {
    const failures = [];
    const seen = new Set();

    // Text contrast. Miss that taught this: scroll-reveal sections were
    // measured at opacity 0; runners now scroll first and skip opacity < 0.05.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (!t.textContent.trim()) continue;
      const el = t.parentElement;
      if (!el || seen.has(el) || !visible(el)) continue;
      seen.add(el);
      // Screen-reader-only text (1px, clipped) is never seen. Miss that taught
      // this: every dialog's hidden "Close" label was reported as faint text.
      const box = el.getBoundingClientRect();
      if (box.width <= 2 && box.height <= 2) continue;
      if (el.closest("[aria-hidden='true']") || el.closest("svg") || el.closest("script,style,noscript")) continue;
      // Emoji paint in their own colours, so their CSS colour says nothing.
      // Miss that taught this: once gradients were read where words sit, the
      // 🌕 on /team's moon bar measured 1.00:1 against the bar's pale middle.
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("");
      if (EMOJI_ONLY.test(own)) continue;
      const cs = getComputedStyle(el);
      let fg = parse(cs.color);
      if (!fg) continue;
      const opacity = opacityOf(el);
      if (opacity < 0.05) continue;
      const size = parseFloat(cs.fontSize);
      const bold = Number(cs.fontWeight) >= 700;
      const large = size >= 24 || (bold && size >= 18.66);
      const need = large ? 3 : 4.5;
      const disabled = el.closest("button[disabled], [aria-disabled='true'], fieldset[disabled]");
      if (pictureBehind(el, linesNow(el).filter((l) => !l.clipped))) {
        // Measured from the screen by sampleOverPictures, line by line.
        if (disabled) continue;
        el.setAttribute("data-audit-pix", "");
        overPictures.push({ el, rects: () => linesNow(el), fg: { ...fg, a: fg.a * opacity }, need, kind: "contrast", who: `"${label(el)}"`, detail: `${size}px`, measured: new Set(), worst: Infinity });
        continue;
      }
      const bg = bgOf(el);
      fg = blend({ ...fg, a: fg.a * opacity }, bg);
      const r = ratio(fg, bg);
      if (r < need && !disabled) failures.push(`contrast ${r.toFixed(2)} < ${need}: "${label(el)}" (${size}px)`);
    }

    // An icon that is a control's only visible label (a close cross, a share
    // arrow) needs 3:1 against what is behind it (WCAG 1.4.11). Its colour is
    // the strongest stroke or fill it draws; over a picture it is measured
    // from the screen like words. Miss that taught this: four light windows
    // drew their close cross in cream on white, 1.16:1, and nothing measured
    // a drawing, only words (review of PR 283, 2026-12-23).
    for (const ctl of [root, ...root.querySelectorAll(PRESSABLE)]) {
      if (!ctl.matches(PRESSABLE) || !visible(ctl) || ctl.matches(":disabled, [aria-disabled='true']") || ctl.closest("[aria-hidden='true'], [inert]")) continue;
      if (shownWords(ctl)) continue;
      const icon = [...ctl.querySelectorAll("svg")].find((s) => {
        const b = s.getBoundingClientRect();
        return b.width >= 6 && b.height >= 6 && visible(s) && !s.parentElement.closest("svg");
      });
      if (!icon) continue;
      const opacity = opacityOf(icon);
      const ink = inkOf(icon, bgOf(icon));
      if (!ink || opacity < 0.05) continue;
      const fg = { ...ink, a: ink.a * opacity };
      const box = icon.getBoundingClientRect();
      if (pictureBehind(icon, [box])) {
        icon.setAttribute("data-audit-pix-icon", "");
        overPictures.push({ el: icon, ctl, rects: () => [icon.getBoundingClientRect()], fg, need: 3, kind: "icon", who: `the icon on "${label(ctl)}"`, detail: "its only label", measured: new Set(), worst: Infinity });
        continue;
      }
      const bg = bgOf(icon);
      const r = ratio(blend(fg, bg), bg);
      if (r < 3) failures.push(`icon ${r.toFixed(2)} < 3: "${label(ctl)}" has only its icon to show it, drawn too faint to see`);
    }

    // Text cut off by a box that hides overflow: words pushed past the edge
    // of a box with overflow hidden, or lines below a fixed height, with
    // nothing to say there is more. Miss that taught this (2026-10-21): on
    // phones .tap-44 made the bioregion picker's rows inline-flex, so their
    // realm notes ran past the popover's edge and were cut mid-word; every
    // check passed and only a phone screenshot showed it. Fine: a box that
    // draws its own ellipsis or line clamp, text the reader can scroll to,
    // text wholly outside the box (a closed panel), a carousel's next slide.
    // A line's box is taller than its glyphs, so a line counts as cut only
    // when over a third of it is outside.
    const SLACK = 2;
    const clipInfo = new Map();
    const clipOf = (a) => {
      let s = clipInfo.get(a);
      if (s) return s;
      const cs = getComputedStyle(a);
      s = {
        x: cs.overflowX,
        y: cs.overflowY,
        pos: cs.position,
        contents: cs.display === "contents",
        contained: cs.transform !== "none" || cs.filter !== "none" || /paint|layout|strict|content/.test(cs.contain || ""),
        ellipsis: cs.textOverflow === "ellipsis",
        clamp: [cs.getPropertyValue("-webkit-line-clamp"), cs.getPropertyValue("line-clamp")].some((v) => v && v !== "none"),
        hidden: (cs.clip && cs.clip !== "auto") || (cs.clipPath && cs.clipPath !== "none"),
        slide: a.getAttribute("aria-roledescription") === "slide",
      };
      clipInfo.set(a, s);
      return s;
    };
    const cutOf = (el, lines) => {
      // An absolute box escapes the static boxes between it and its
      // containing block; a fixed one escapes all but transformed ones.
      let escape = null;
      let inSlide = false;
      for (let a = el; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
        const s = clipOf(a);
        if (s.contents) continue;
        if (a !== el && escape) {
          if (escape === "fixed" ? !s.contained : s.pos === "static" && !s.contained) continue;
          escape = null;
        }
        const clipX = s.x === "hidden" || s.x === "clip", clipY = s.y === "hidden" || s.y === "clip";
        const scrollX = s.x === "auto" || s.x === "scroll", scrollY = s.y === "auto" || s.y === "scroll";
        if (clipX || clipY || scrollX || scrollY) {
          if (s.hidden) return null;
          if (inSlide && (clipX || clipY)) return null;
          const b = a.getBoundingClientRect();
          const L = b.left + a.clientLeft, T = b.top + a.clientTop, R = L + a.clientWidth, B = T + a.clientHeight;
          if (clipX || clipY) {
            const shown = lines.filter((r) => (!clipX || Math.min(r.right, R) > Math.max(r.left, L)) && (!clipY || Math.min(r.bottom, B) > Math.max(r.top, T)));
            if (!shown.length) return null;
            if (clipX && !s.ellipsis) {
              const over = Math.max(...lines.map((r) => r.right - R)), under = Math.max(...lines.map((r) => L - r.left));
              if (over > SLACK) return { a, edge: `${Math.round(over)}px past the right edge` };
              if (under > SLACK) return { a, edge: `${Math.round(under)}px past the left edge` };
            }
            if (clipY && !s.clamp) {
              for (const r of lines) {
                const out = Math.max(0, r.bottom - B) + Math.max(0, T - r.top);
                if (out > 0.35 * r.height) {
                  return { a, edge: r.bottom > B ? `${Math.round(r.bottom - B)}px below the bottom edge` : `${Math.round(T - r.top)}px above the top edge` };
                }
              }
            }
          }
          // From here up the reader sees only the part inside this box: past
          // a box that scrolls, or draws its own ellipsis or clamp, the words
          // are reachable or marked as cut on purpose.
          const keepX = scrollX || (clipX && s.ellipsis), keepY = scrollY || (clipY && s.clamp);
          if (keepX || keepY) {
            lines = lines
              .map((r) => ({
                left: keepX ? Math.max(r.left, L) : r.left,
                right: keepX ? Math.min(r.right, R) : r.right,
                top: keepY ? Math.max(r.top, T) : r.top,
                bottom: keepY ? Math.min(r.bottom, B) : r.bottom,
                height: r.height,
              }))
              .filter((r) => r.right > r.left && r.bottom > r.top);
            if (!lines.length) return null;
          }
        }
        if (s.slide) inSlide = true;
        if (s.pos === "fixed") escape = "fixed";
        else if (s.pos === "absolute") escape = "absolute";
      }
      return null;
    };
    const cutSeen = new Set();
    const clipWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = clipWalker.nextNode(); t; t = clipWalker.nextNode()) {
      const text = t.textContent.trim();
      if (!text) continue;
      const el = t.parentElement;
      if (!el || cutSeen.has(el) || !visible(el) || opacityOf(el) < 0.05) continue;
      if (el.closest("[aria-hidden='true'], svg, script, style, noscript")) continue;
      const box = el.getBoundingClientRect();
      if (box.width <= 2 && box.height <= 2) continue;
      const range = document.createRange();
      range.selectNodeContents(t);
      const lines = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
      if (!lines.length) continue;
      const cut = cutOf(el, lines);
      if (!cut) continue;
      cutSeen.add(el);
      const cls = cut.a.getAttribute("class");
      const where = `${cut.a.tagName.toLowerCase()}${cls ? "." + cls.trim().split(/\s+/).slice(0, 2).join(".") : ""}`;
      failures.push(`text cut off (${cut.edge} of ${where}): "${text.replace(/\s+/g, " ").slice(0, 60)}"`);
    }

    // Placeholders.
    for (const el of root.querySelectorAll("input[placeholder], textarea[placeholder]")) {
      if (!visible(el) || !el.getAttribute("placeholder")) continue;
      const ph = parse(getComputedStyle(el, "::placeholder").color);
      if (!ph) continue;
      const bg = bgOf(el);
      const r = ratio(blend(ph, bg), bg);
      if (r < 4.5) failures.push(`placeholder ${r.toFixed(2)} < 4.5: "${el.getAttribute("placeholder").slice(0, 50)}"`);
    }

    // Placeholders cut off. A one-line field cannot wrap, so a long example
    // loses its end: Week 3's board read "Type a word and press Ente" and "The
    // human need, and the living wa" on a phone and passed every check here
    // (2026-10-14). Measured against the field's text box, 2px of slack for the
    // last glyph's edge. Textareas wrap, so they are not measured. The box is
    // worked out from the field's outside: Chrome 159 gives a one-line field's
    // clientWidth without its padding, which read as cut off on every page
    // with the footer (2026-12-25).
    const measure = document.createElement("canvas").getContext("2d");
    for (const el of root.querySelectorAll("input[placeholder]")) {
      if (!visible(el) || el.value) continue;
      const text = el.getAttribute("placeholder");
      if (!text) continue;
      const cs = getComputedStyle(el);
      const ph = getComputedStyle(el, "::placeholder");
      measure.font = `${ph.fontStyle} ${ph.fontWeight} ${ph.fontSize} ${ph.fontFamily}`;
      const need = measure.measureText(text).width;
      const room = el.offsetWidth - ["borderLeftWidth", "borderRightWidth", "paddingLeft", "paddingRight"].reduce((sum, side) => sum + parseFloat(cs[side]), 0);
      if (need > room + 2) failures.push(`placeholder cut off (${Math.round(need)}px in ${Math.round(room)}px): "${text.slice(0, 50)}"`);
    }

    // Words that spill out of their own button. Nothing hides them, so the cut
    // off check passes, and the page is no wider, so overflow passes too: the
    // SEEDS claim's "Send my claim for review" ran over both sides of its
    // button on a phone, and only the screenshot showed it (2026-12-22). A
    // badge hung on a corner is placed absolutely and is left alone. Words a box
    // inside the button already cuts with an ellipsis don't spill: Outbound's
    // Audience picker was reported for a list name it shortens (2026-12-23).
    for (const el of root.querySelectorAll("button, a[href], summary, [role=button], [role=tab]")) {
      if (!visible(el) || opacityOf(el) < 0.05) continue;
      const cs = getComputedStyle(el);
      const fill = parse(cs.backgroundColor);
      const boxed = (fill && fill.a > 0) || cs.backgroundImage !== "none" || parseFloat(cs.borderLeftWidth) > 0;
      if (!boxed || cs.overflowX !== "visible") continue;
      const box = el.getBoundingClientRect();
      const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let over = 0;
      for (let node = words.nextNode(); node; node = words.nextNode()) {
        if (!node.textContent.trim() || !visible(node.parentElement)) continue;
        let hung = false;
        let [from, to] = [-Infinity, Infinity];
        for (let up = node.parentElement; up && up !== el; up = up.parentElement) {
          const ucs = getComputedStyle(up);
          if (/absolute|fixed/.test(ucs.position)) hung = true;
          if (ucs.overflowX !== "visible") {
            const b = up.getBoundingClientRect();
            [from, to] = [Math.max(from, b.left), Math.min(to, b.right)];
          }
        }
        if (hung) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) {
          if (r.width > 1) over = Math.max(over, box.left - Math.max(r.left, from), Math.min(r.right, to) - box.right);
        }
      }
      if (over > 1) failures.push(`words spill ${Math.round(over)}px out of their button: "${label(el)}"`);
    }

    // Field edges and typed text. Miss that taught typed text: input values
    // are not text nodes, so the contrast walk never saw them. An empty field
    // you can type in is measured too: /community's search box wrote dark green
    // on dark green (a light card's ink on the dark theme's fill), and passed
    // here because nobody had typed in it yet (2026-12-22).
    for (const el of root.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=range]):not([type=file]), textarea, select")) {
      if (!visible(el) || opacityOf(el) < 0.05) continue;
      const cs = getComputedStyle(el);
      const width = parseFloat(cs.borderBottomWidth);
      const border = parse(cs.borderBottomColor);
      const fill = parse(cs.backgroundColor);
      const around = el.parentElement ? bgOf(el.parentElement) : WHITE;
      const fieldFill = fill && fill.a > 0 ? blend(fill, around) : around;
      const edge = width >= 1 && border ? blend(border, around) : fieldFill;
      let r = Math.max(ratio(edge, around), ratio(fieldFill, around));
      // A box with no edge or fill of its own, drawn by the row it sits in (a
      // search box over a list: cmdk's input, the bioregion pickers): the
      // row's bottom line is its edge, and it still needs 3:1 (2026-10-21).
      if (r < 3 && !(width >= 1) && !(fill && fill.a > 0) && el.parentElement) {
        const row = getComputedStyle(el.parentElement);
        const line = parse(row.borderBottomColor);
        if (parseFloat(row.borderBottomWidth) >= 1 && line) {
          const outside = el.parentElement.parentElement ? bgOf(el.parentElement.parentElement) : WHITE;
          r = Math.max(r, ratio(blend(line, outside), outside));
        }
      }
      if (r < 3) failures.push(`field edge ${r.toFixed(2)} < 3: "${label(el)}"`);
      const canType = el.tagName !== "SELECT" && !el.disabled && !el.readOnly;
      if (el.value || canType) {
        const ink = parse(cs.color);
        if (ink) {
          const tr = ratio(blend(ink, fieldFill), fieldFill);
          if (tr < 4.5) failures.push(`typed text ${tr.toFixed(2)} < 4.5: "${label(el)}"`);
        }
      }
    }

    // Touch targets: 44px on touch screens (WCAG 2.5.5), 24px for a mouse
    // (WCAG 2.5.8), the same split the site's Button makes with
    // pointer-coarse:min-h-11. Miss that taught this: 44px everywhere flagged
    // every desktop nav item, burying the real problems.
    const MIN = matchMedia("(pointer: coarse)").matches ? 44 : 24;
    // A <summary> is a control too: the admin export's "Each project's card"
    // disclosures were 16px tall and nothing here looked at them (2026-10-14).
    // So is a row in a list or menu: the bioregion picker's rows were 32px on
    // phones and nothing measured an option (2026-10-21).
    for (const el of root.querySelectorAll("button, a[href], summary, input:not([type=hidden]), select, textarea, [role=radio], [role=checkbox], [role=button], [role=tab], [role=switch], [role=option], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio]")) {
      if (!visible(el) || opacityOf(el) < 0.05) continue;
      // The clickable area is the element plus everything inside it: a tap on
      // a child lands on the parent link. Miss that taught this: the site's
      // <Link><Button> pattern measured as a 22px inline strip around a full
      // size button.
      let r = el.getBoundingClientRect();
      for (const child of el.querySelectorAll("*")) {
        const c = child.getBoundingClientRect();
        if (c.width === 0 || c.height === 0) continue;
        const left = Math.min(r.left, c.left), top = Math.min(r.top, c.top);
        const right = Math.max(r.right, c.right), bottom = Math.max(r.bottom, c.bottom);
        r = { left, top, right, bottom, width: right - left, height: bottom - top };
      }
      // Screen-reader-only controls (a skip link that appears on focus).
      if (r.width <= 2 && r.height <= 2) continue;
      if (el.matches("input[type=checkbox], input[type=radio], [role=checkbox], [role=switch], [role=radio]")) {
        // Wrapped in its label, or labelled from beside it in a full-height row.
        const lab = el.closest("label") || (el.id && document.querySelector('label[for="' + el.id + '"]') ? el.parentElement : null);
        if (lab && lab.getBoundingClientRect().height >= MIN) continue;
      }
      // Links inside running text are exempt (WCAG 2.5.8 inline exception).
      if (el.matches("a") && inSentence(el)) continue;
      if (r.height < MIN && r.width < MIN) failures.push(`target ${Math.round(r.width)}x${Math.round(r.height)}: "${label(el)}"`);
      else if (r.height < MIN && !el.matches("textarea")) failures.push(`target height ${Math.round(r.height)}: "${label(el)}"`);
    }

    // Reachable by keyboard (WCAG 2.1.1). A div, span or SVG shape given
    // role=button (or link, checkbox...) takes focus only with a tabindex;
    // without one Tab skips it and Enter or Space never presses it. Items a
    // composite widget parks at tabindex=-1 count as reachable. Miss that
    // taught this: the progress map's landmarks were <g role="button"> with a
    // click handler alone, and the focus walk below only visits what can take
    // focus, so it never saw them (2026-10-20).
    for (const el of root.querySelectorAll("[role=button], [role=link], [role=checkbox], [role=radio], [role=switch], [role=tab]")) {
      if (el.matches("a[href], button, input, select, textarea, summary") || el.hasAttribute("tabindex") || el.isContentEditable) continue;
      if (!visible(el) || opacityOf(el) < 0.05 || el.getAttribute("aria-disabled") === "true" || el.closest("[aria-hidden='true'], [inert]")) continue;
      failures.push(`keyboard: ${el.getAttribute("role")} "${label(el)}" has no tabindex, so Tab never reaches it`);
    }

    // Placement: a control its own CSS places with position absolute or fixed
    // has to stay placed. The hub's touch rule (index.css, pointer: coarse)
    // sets position: relative on every button and role=button, radio,
    // checkbox and switch that lacks .no-touch-extend, and it outranks a single
    // class or a Tailwind utility. Miss that taught this: on phones United
    // Planet's Quest ring buttons drifted off their segments, so a tap could
    // choose the wrong Quest, and the sign-in dialog's close button fell to the
    // dialog's foot. The ring buttons are transparent, so no number and no
    // screenshot showed it; a live check at 320px found it (2026-12-17).
    {
      const placed = [];
      const clobbers = [];
      const walk = (rules) => {
        for (const r of rules) {
          if (!r.selectorText && r.cssRules) {
            if (r.media && !matchMedia(r.media.mediaText).matches) continue;
            walk(r.cssRules);
            continue;
          }
          const pos = r.style?.getPropertyValue?.("position");
          if (!r.selectorText || !pos) continue;
          if (pos === "absolute" || pos === "fixed") placed.push(r.selectorText);
          else if (pos === "relative" && r.selectorText.includes("no-touch-extend")) clobbers.push(r.selectorText);
        }
      };
      for (const sh of document.styleSheets) {
        try { walk(sh.cssRules); } catch { /* a cross-origin sheet */ }
      }
      const matchesAny = (el, list) => list.find((s) => { try { return el.matches(s); } catch { return false; } });
      if (clobbers.length) {
        for (const el of root.querySelectorAll("button, [role=button], [role=checkbox], [role=radio], [role=switch]")) {
          if (!visible(el) || !["relative", "static"].includes(getComputedStyle(el).position)) continue;
          const sel = matchesAny(el, placed);
          if (sel && matchesAny(el, clobbers)) failures.push(`placement: "${label(el)}" is placed by ${sel.slice(0, 60)} (absolute) but the touch rule makes it relative, so it sits in the flow: add .no-touch-extend`);
        }
      }
    }

    // Not shown: a section still at opacity 0 after the walk down the page.
    // Every check here skips what can't be seen, so without this a section
    // that never faded in passed all of them. Miss that taught this: see
    // revealAll below (2026-12-22).
    for (const el of root.querySelectorAll("[style*='opacity']")) {
      if (el.style.opacity === "" || Number(el.style.opacity) !== 0 || opacityOf(el) >= 0.05) continue;
      const cs = getComputedStyle(el);
      if (!visible(el) || cs.pointerEvents === "none" || !(el.innerText ?? "").trim()) continue; // SVG shapes have no innerText
      if (el.closest("[aria-hidden='true'], [inert]") || el.parentElement?.closest("[data-audit-unshown]")) continue;
      el.setAttribute("data-audit-unshown", "");
      failures.push(`not shown: "${label(el)}" never faded in, so nothing in it was measured`);
    }

    // Reading order on a narrow screen (WCAG 1.3.2, 2.4.3). Screen readers
    // and Tab follow the page's order; a sighted reader on a phone follows
    // the stack. A flex or grid box whose CSS (order, a reversed direction,
    // grid placement) shows a later item above or before an earlier one makes
    // the two disagree where it matters: two items that both hold a control
    // (Tab jumps back up the screen) or both hold sentences (prose read out of
    // order). A stat tile that shows its number above its label, or a toolbar
    // that moves a clock, reorders nothing anyone reads as a sequence, and
    // the first version of this check flagged 110 of those (2026-12-22).
    // Narrow screens only, where everything stacks into one reading line.
    // Added 2026-12-22, the check CLAUDE.md listed as "not yet covered".
    if (innerWidth < 768) {
      const FOCUS = "a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex='-1'])";
      const PROSE = "p, h1, h2, h3, h4, h5, h6, li, blockquote, dd, figcaption";
      const words = (n) => (n.innerText ?? n.textContent ?? "").trim();
      const kinds = (el) => {
        if (el.closest("[aria-hidden='true']")) return { control: false, prose: false };
        const control = el.matches(FOCUS) || !!el.querySelector(FOCUS);
        const prose = [el, ...el.querySelectorAll(PROSE)].some((n) => n.matches(PROSE) && words(n).length >= 20);
        return { control, prose };
      };
      // A box that fills column by column (grid-auto-flow: column, a
      // wrapping flex column) reads down each column, then across: there an
      // item to the left comes first. Miss that taught this: the ship's
      // two-row photo carousel was flagged for Tab going down, then up and
      // right, the order it is laid out in (2026-12-23).
      const shownBefore = (b, a, colMajor) =>
        colMajor
          ? b.right <= a.left + 2 || (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 * Math.min(a.width, b.width) && b.bottom <= a.top + 2)
          : b.bottom <= a.top + 2 || (Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5 * Math.min(a.height, b.height) && b.right <= a.left + 2);
      const name = (el) => (el.getAttribute("aria-label") || words(el) || el.tagName).replace(/\s+/g, " ").slice(0, 40);
      // A display: contents wrapper draws no box: its children are the flex
      // or grid items, so they are read as the box's own.
      const itemsOf = (box) => [...box.children].flatMap((c) => {
        const st = getComputedStyle(c);
        if (st.display === "contents") return itemsOf(c);
        return st.position !== "absolute" && st.position !== "fixed" && visible(c) ? [c] : [];
      });
      // Each item is compared with the nearest earlier item of its own kind,
      // one run over controls and one over prose, so a control between two
      // passages (or words between two controls) can't hide a swap. Miss
      // that taught this: comparing only neighbours that shared a kind passed
      // "text, button, text with order-first" and "button, text, button with
      // order-first" (review of PR 280, 2026-12-23).
      for (const box of [root, ...root.querySelectorAll("*")]) {
        const cs = getComputedStyle(box);
        if (!/flex|grid/.test(cs.display) || !visible(box) || opacityOf(box) < 0.05) continue;
        const items = itemsOf(box).map((el) => ({ el, ...kinds(el) }));
        const colMajor = (/grid/.test(cs.display) && cs.gridAutoFlow.includes("column")) || (/flex/.test(cs.display) && cs.flexDirection.startsWith("column") && cs.flexWrap !== "nowrap");
        const why = cs.flexDirection.includes("reverse") ? cs.flexDirection : "CSS order or grid placement";
        for (const kind of ["control", "prose"]) {
          const run = items.filter((it) => it[kind]);
          for (let i = 1; i < run.length; i++) {
            const [a, b] = [run[i - 1], run[i]];
            if (!shownBefore(b.el.getBoundingClientRect(), a.el.getBoundingClientRect(), colMajor)) continue;
            failures.push(`reading order: "${name(b.el)}" shows before "${name(a.el)}" on a narrow screen, but ${kind === "control" ? "Tab reaches it" : "a screen reader reads it"} after (${why})`);
            break;
          }
        }
      }
    }

    // Colour only (WCAG 1.4.1), part 1: a link inside a sentence needs a cue
    // besides colour (underline, weight or a bottom border).
    for (const el of root.querySelectorAll("a[href]")) {
      if (!visible(el) || !inSentence(el) || opacityOf(el) < 0.05) continue;
      const cs = getComputedStyle(el);
      const pcs = getComputedStyle(el.parentElement);
      const underlined = cs.textDecorationLine.includes("underline");
      const heavier = Number(cs.fontWeight) - Number(pcs.fontWeight) >= 200;
      const bordered = parseFloat(cs.borderBottomWidth) >= 1 && cs.borderBottomStyle !== "none";
      if (!underlined && !heavier && !bordered) {
        const lc = parse(cs.color);
        const tc = parse(pcs.color);
        const r = lc && tc ? ratio(lc, tc).toFixed(2) : "?";
        failures.push(`colour only: link "${label(el)}" differs from its sentence by colour alone (${r}:1)`);
      }
    }

    // Colour only, part 2: a chosen toggle, tab or chip must differ from its
    // unchosen siblings by more than colour (weight, border, icon, text, mark).
    const STATE = "[aria-pressed], [role=radio][aria-checked], [role=tab][aria-selected], [role=option][aria-selected], [data-state=active], [data-state=on], [aria-current]";
    const signature = (el) => {
      const cs = getComputedStyle(el);
      const content = el.cloneNode(true);
      content.querySelectorAll("*").forEach((n) => { n.removeAttribute("class"); n.removeAttribute("style"); });
      return {
        weight: cs.fontWeight,
        border: `${cs.borderTopWidth} ${cs.borderTopStyle}`,
        deco: cs.textDecorationLine,
        outline: cs.outlineStyle === "none" ? "none" : cs.outlineWidth,
        shadow: cs.boxShadow === "none" ? "none" : "some",
        content: content.innerHTML.replace(/\s+/g, " ").replace(/ (aria|data)-[a-z-]+="[^"]*"/g, ""),
      };
    };
    const isOn = (el) =>
      el.getAttribute("aria-pressed") === "true" ||
      el.getAttribute("aria-checked") === "true" ||
      el.getAttribute("aria-selected") === "true" ||
      el.getAttribute("data-state") === "active" ||
      el.getAttribute("data-state") === "on" ||
      (el.hasAttribute("aria-current") && el.getAttribute("aria-current") !== "false");
    const groups = new Map();
    for (const el of root.querySelectorAll(STATE)) {
      if (!visible(el) || !el.parentElement) continue;
      if (!groups.has(el.parentElement)) groups.set(el.parentElement, []);
      groups.get(el.parentElement).push(el);
    }
    for (const members of groups.values()) {
      const on = members.find(isOn);
      const off = members.find((m) => !isOn(m));
      if (!on || !off || members.length < 2) continue;
      const a = signature(on);
      const b = signature(off);
      const differs = Object.keys(a).some((k) => k !== "content" && a[k] !== b[k]) ||
        a.content.replace(on.textContent, "") !== b.content.replace(off.textContent, "");
      if (!differs) failures.push(`colour only: chosen "${label(on)}" differs from "${label(off)}" by colour alone`);
    }

    // A mark drawn by CSS (a tick, a plus, an arrow) joins the control's name,
    // so a screen reader says "check mark 12, selected". The state already says
    // it: give the mark empty alt text, content: "✓" / "". Miss that taught
    // this: United Planet's chosen chips passed every check, and only a browser
    // run looking for the radio called "12" found it named "✓ 12" (2026-12-22).
    for (const el of root.querySelectorAll("button, summary, a[href], [role=button], [role=radio], [role=tab], [role=checkbox], [role=switch], [role=option]")) {
      if (!visible(el)) continue;
      const mark = [el, ...el.querySelectorAll("*")].flatMap((n) =>
        n.closest("[aria-hidden=true]") ? [] : ["::before", "::after"].map((p) => getComputedStyle(n, p).content)
      ).find((c) => /^"/.test(c) && !/" \/ "/.test(c) && /[\p{So}\p{Sm}]/u.test(c));
      if (mark) failures.push(`drawn mark read aloud: ${mark} joins the name of "${label(el)}" (use content: ${mark} / "")`);
    }

    // Wider than the screen. The hub clamps html and body (index.css:
    // overflow-x clip, then hidden), so a page can never scroll sideways and
    // the old scrollWidth test could not fire: content past the right edge
    // was cut off with no finding. Measure with the clamp lifted for a moment.
    // Miss that taught this: the self-test's first box 40px wider than the
    // screen passed, and at 320px United Planet's misplaced ring buttons sat
    // past the edge while this reported 0px (2026-12-17).
    const lift = document.createElement("style");
    lift.textContent = "html, body { overflow-x: visible !important; max-width: none !important; }";
    document.head.appendChild(lift);
    const over = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth;
    lift.remove();
    if (over > 1) failures.push(`page is ${over}px wider than the screen (it scrolls sideways, or the edge cuts it off)`);

    // Words pressed against the inside of their own bordered box: a panel lost
    // its padding. Miss that taught this: Week 4's "Every week's board" card
    // reused a class another list had already given `padding: 0`, so its text
    // sat on the panel's border, and every other check passed (2026-10-21).
    for (const box of root.querySelectorAll("div, section, article, aside, li, ul, ol, form, fieldset")) {
      const cs = getComputedStyle(box);
      const bl = parseFloat(cs.borderLeftWidth);
      if (bl < 1 || cs.borderLeftStyle === "none" || parseFloat(cs.paddingLeft) >= 4 || !visible(box)) continue;
      const edge = parse(cs.borderLeftColor);
      if (!edge || edge.a < 0.1 || parseFloat(cs.borderTopWidth) < 1) continue;
      const left = box.getBoundingClientRect().left + bl;
      const tw = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let t = tw.nextNode(); t; t = tw.nextNode()) {
        if (!t.textContent.trim() || !t.parentElement || !visible(t.parentElement)) continue;
        if (t.parentElement.closest("[aria-hidden='true']")) continue;
        // A control inside the box carries its own padding: its words are judged against its own edge.
        const ctl = t.parentElement.closest("button, a, input, select, textarea, label");
        if (ctl && ctl !== box && box.contains(ctl)) continue;
        const range = document.createRange();
        range.selectNodeContents(t);
        const r = range.getBoundingClientRect();
        if (r.width > 0 && r.left - left < 3) {
          failures.push(`text on its border: "${t.textContent.trim().slice(0, 40)}" touches the inside edge of its box (padding ${cs.paddingLeft})`);
          break;
        }
      }
    }
    // An icon or a badge pressed out of shape: its classes ask for a square
    // (w-10 h-10) and it is drawn narrower, because words beside it took the
    // room, or higher, because a touch rule made it 44px one way. The site had
    // 128 on phones, some circles a quarter as wide as high, and every check
    // passed: contrast, size and place were fine (2026-12-24).
    const side = /^(w|h)-(\d+(?:\.5)?|\[[^\]]+\])$/;
    const squeezed = new Set();
    for (const el of root.querySelectorAll("[class]")) {
      const classes = (el.getAttribute("class") ?? "").split(/\s+/);
      const w = classes.filter((c) => side.test(c) && c[0] === "w").map((c) => c.slice(2));
      const h = classes.filter((c) => side.test(c) && c[0] === "h").map((c) => c.slice(2));
      // Another width or height on the same element (sm:w-auto, min-w-40) means it isn't always a square.
      if (w.length !== 1 || h.length !== 1 || w[0] !== h[0] || classes.some((c) => /(^|:)(min-|max-)?[wh]-/.test(c) && !side.test(c) && !/^(pointer-coarse:)?min-[wh]-(0|11)$/.test(c))) continue;
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || Math.min(r.width, r.height) >= 0.88 * Math.max(r.width, r.height)) continue;
      const beside = (el.closest("button, a, li, p, h1, h2, h3, h4, label") ?? el.parentElement)?.textContent.trim().replace(/\s+/g, " ").slice(0, 40) || (el.parentElement?.parentElement?.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
      squeezed.add(`squeezed: ${el.tagName.toLowerCase() === "svg" ? "an icon" : "a square"} (w-${w[0]} h-${w[0]}) is drawn ${Math.round(r.width)}x${Math.round(r.height)}, beside "${beside}"`);
    }
    failures.push(...squeezed);
    // A hint under a field that the field doesn't point to (aria-describedby):
    // a screen reader reads the label and never the hint. Miss that taught
    // this: Week 4's seat form said "Ask them first: this board is public"
    // under "Who on your team", and a VoiceOver user typing a teammate's full
    // name never heard it (2026-10-15).
    for (const ctl of root.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select")) {
      if (!visible(ctl)) continue;
      const next = ctl.nextElementSibling;
      if (!next || next.tagName !== "P" || !visible(next) || !next.textContent.trim()) continue;
      const ids = (ctl.getAttribute("aria-describedby") || "").split(/\s+/);
      if (!next.id || !ids.includes(next.id)) failures.push(`hint not tied: "${next.textContent.trim().slice(0, 50)}" under "${label(ctl)}" is not in its aria-describedby`);
    }
    // A Save that is disabled while the form holds words: it can't be focused,
    // so Enter and a screen reader get no reason why. Use aria-disabled and say
    // what's missing in a live region. Miss that taught this: Week 4's card
    // forms disabled Save with the reason in a plain paragraph (2026-10-15).
    for (const form of root.querySelectorAll("form")) {
      const save = form.querySelector("button[type=submit][disabled], button:not([type])[disabled]");
      if (!save || !visible(save) || form.getAttribute("aria-busy") === "true") continue;
      // Only fields someone can type in count. A form whose every field is
      // disabled is read-only (Week 3's note on a board closed to writing):
      // it shows saved words, and there is nothing for Save to explain.
      const typed = [...form.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea")]
        .some((f) => !f.disabled && !f.readOnly && f.value.trim());
      if (typed) failures.push(`silent save: "${label(save)}" is disabled while the form holds words; use aria-disabled and say what's missing`);
    }

    // Endless animations the compositor cannot run. Each one makes the browser
    // restyle and repaint on the main thread every frame, forever, and every
    // keystroke on the page waits behind that work. Only transform, opacity and
    // filter on an ordinary element run off the main thread; a shape inside an
    // SVG never does. Miss that taught this: the mycelium background pulsed 21
    // SVG shapes on every page, Google Translate's hidden spinner turned
    // forever, and CTA, role-card and badge glows animated background-position
    // and box-shadow, so typing took 50 to 100ms per key on a mid-range phone
    // and nothing here looked at motion (2026-10-14).
    const COMPOSITED = new Set(["opacity", "transform", "translate", "rotate", "scale", "filter", "backdrop-filter", "offset-distance", "offset-rotate"]);
    const animSeen = new Set();
    for (const a of document.getAnimations ? document.getAnimations() : []) {
      const effect = a.effect;
      const target = effect && effect.target;
      if (a.playState !== "running" || !target || !root.contains(target)) continue;
      if (effect.getComputedTiming().endTime !== Infinity) continue;
      const props = new Set();
      for (const kf of effect.getKeyframes()) {
        for (const k of Object.keys(kf)) {
          if (!["offset", "computedOffset", "easing", "composite"].includes(k)) props.add(k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()));
        }
      }
      const svgShape = target instanceof SVGElement && !(target instanceof SVGSVGElement);
      const slow = [...props].filter((p) => !COMPOSITED.has(p));
      // A blur or drop-shadow filter moves pixels, and Chrome keeps that
      // animation on the main thread too.
      if (effect.getKeyframes().some((kf) => /blur\(|drop-shadow\(/.test(String(kf.filter || "") + String(kf.backdropFilter || "")))) slow.push("a blur or drop-shadow filter");
      if (!svgShape && !slow.length) continue;
      const name = a.animationName || a.transitionProperty || "animation";
      const where = `${target.tagName.toLowerCase()}${target.getAttribute("class") ? "." + target.getAttribute("class").trim().split(/\s+/).slice(0, 2).join(".") : ""}`;
      const why = svgShape ? "a shape inside an SVG" : slow.join(", ");
      const msg = `main thread: endless "${name}" on ${where} animates ${why}; use transform or opacity on an ordinary element`;
      if (animSeen.has(msg)) continue;
      animSeen.add(msg);
      failures.push(msg);
    }
    // SVG's own <animate> (SMIL) never leaves the main thread either, and
    // document.getAnimations() does not list it.
    for (const el of root.querySelectorAll("animate, animateTransform, animateMotion, set")) {
      if (el.getAttribute("repeatCount") !== "indefinite" && el.getAttribute("repeatDur") !== "indefinite") continue;
      const msg = `main thread: endless SVG <${el.tagName}> on ${el.getAttribute("attributeName") || "its path"}; draw it still, or move an ordinary element with a CSS transform`;
      if (animSeen.has(msg)) continue;
      animSeen.add(msg);
      failures.push(msg);
    }
    return failures;
  }

  // ─── Focus ────────────────────────────────────────────────────────────
  const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1']), [contenteditable=true]";
  // Only what can be seen: an outline's colour changing while the outline is
  // off is invisible. Miss that taught this: the self-test's no-focus button
  // passed because its hidden outline changed colour.
  const looks = (el) => {
    if (!el) return "";
    const cs = getComputedStyle(el);
    const outlineOn = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
    return [outlineOn ? cs.outlineStyle : "none", outlineOn ? cs.outlineWidth : "0", outlineOn ? cs.outlineColor : "-", cs.boxShadow,
      cs.borderTopColor, cs.borderBottomColor, cs.borderTopWidth, cs.backgroundColor, cs.color, cs.textDecorationLine].join("|");
  };
  // A shape inside an SVG (a <g role="button">, an SVG link) shows focus only
  // in what it draws: Safari paints no outline or box-shadow on it, and Chrome
  // paints the outline around its whole box. So for these only the shapes
  // inside count: one that appears, or whose fill or stroke changes. Miss that
  // taught this: the site's focus ring, an outline plus a box-shadow ring,
  // measured as strong on the progress map's landmarks while Safari drew
  // nothing (2026-10-20).
  const inSvg = (el) => el instanceof SVGElement && !!el.ownerSVGElement;
  const paintOf = (el) => [el, ...el.querySelectorAll("*")].map((n) => {
    let shown = true;
    for (let m = n; m && m !== el.parentElement; m = m.parentElement) {
      if (getComputedStyle(m).display === "none") { shown = false; break; }
    }
    const cs = getComputedStyle(n);
    return [shown && cs.visibility !== "hidden", cs.opacity, cs.fill, cs.fillOpacity, cs.stroke, cs.strokeWidth, cs.strokeOpacity].join("|");
  });
  // An element's focus can show on itself, its parent (focus-within), or the
  // next sibling (peer-focus-visible, as the sr-only TickBox does).
  const trio = (el) => (inSvg(el) ? paintOf(el) : [looks(el), looks(el.parentElement), looks(el.nextElementSibling)]);
  const base = new Map();

  function snapFocusables(rootSel) {
    const root = document.querySelector(rootSel) || document.body;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    let i = 0;
    for (const el of root.querySelectorAll(FOCUSABLE)) {
      el.setAttribute("data-audit-focus", String(i));
      base.set(String(i), trio(el));
      i += 1;
    }
    return i;
  }

  function checkActiveFocus(rootSel) {
    const root = document.querySelector(rootSel) || document.body;
    const el = document.activeElement;
    if (!el || el === document.body || !root.contains(el)) return null;
    const idx = el.getAttribute("data-audit-focus");
    if (idx == null || !base.has(idx)) return { idx: null };
    const before = base.get(idx);
    const now = trio(el);
    const same = now.length === before.length;
    const changed = !same || now.some((s, k) => s !== before[k]);
    if (!changed) return { idx, fail: `focus: no visible focus on "${label(el)}"` };
    if (inSvg(el)) {
      // The strongest paint among the shapes that appeared or changed, against
      // what is behind the drawing.
      const around = bgOf(el.ownerSVGElement);
      let best = null;
      [el, ...el.querySelectorAll("*")].forEach((n, k) => {
        if ((same && now[k] === before[k]) || !now[k].startsWith("true|")) return;
        const cs = getComputedStyle(n);
        const o = opacityOf(n);
        for (const [paint, alpha, width] of [[cs.stroke, cs.strokeOpacity, parseFloat(cs.strokeWidth)], [cs.fill, cs.fillOpacity, 1]]) {
          const c = parse(paint);
          if (!c || !(width > 0)) continue;
          const r = ratio(blend({ ...c, a: c.a * Number(alpha) * o }, around), around);
          best = best == null ? r : Math.max(best, r);
        }
      });
      if (best != null && best < 3) return { idx, fail: `focus: ring ${best.toFixed(2)} < 3 on "${label(el)}"` };
      return { idx };
    }
    // A ring that changed: is it strong enough to see? Outline first, then a
    // box-shadow ring, each against what is around the control.
    const cs = getComputedStyle(el);
    const around = bgOf(el.parentElement || el);
    const [b0] = before;
    // The site's safety net (index.css) draws a dark outline and a light ring
    // together, so one of the two shows on every background: judge the
    // stronger ring, never the weaker.
    const rings = [];
    if (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 1 && !b0.startsWith(cs.outlineStyle + "|" + cs.outlineWidth)) {
      const c = parse(cs.outlineColor);
      if (c) rings.push(c);
    }
    if (cs.boxShadow !== "none" && !b0.includes(cs.boxShadow)) {
      const c = firstColour(cs.boxShadow);
      if (c) rings.push(c);
    }
    const otherChange = now[0].split("|").slice(4).join("|") !== before[0].split("|").slice(4).join("|") || now[1] !== before[1] || now[2] !== before[2];
    if (rings.length && !otherChange) {
      const best = Math.max(...rings.map((c) => ratio(blend(c, around), around)));
      if (best < 3) return { idx, fail: `focus: ring ${best.toFixed(2)} < 3 on "${label(el)}"` };
    }
    return { idx };
  }

  /**
   * Covered: a pinned control whose middle belongs to another pinned element,
   * at this scroll position. In-flow controls are left alone, since they can
   * be scrolled clear of a bar; a pinned one stays under it. Layers that cover
   * the page on purpose (a modal, its backdrop) and toasts, which leave by
   * themselves, don't count. Miss that taught this: on phones StickyThumbCta
   * (774 to 832px, z-40) sat behind the bottom navigation (from 779px, z-50),
   * so nobody could tap the main button on five pages, and every check passed
   * because each one looks at an element by itself (2026-12-22).
   */
  const PRESSABLE = "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=checkbox], [role=radio], [role=switch], [role=tab]";
  const isStuck = (cs, r) => {
    const near = (gap, offset) => offset !== "auto" && Math.abs(gap - parseFloat(offset)) <= 1;
    return near(r.top, cs.top) || near(innerHeight - r.bottom, cs.bottom);
  };
  const pinnedBy = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.position === "fixed" || (cs.position === "sticky" && isStuck(cs, n.getBoundingClientRect()))) return n;
    }
    return null;
  };
  // A native <dialog> opened as a modal counts too: its backdrop hit-tests
  // as the dialog itself, which carries no aria-modal and is not full-screen,
  // so United Planet's oath under its sign-in dialog read as "always under a
  // pinned bar" (merge of PR 287, 2026-12-23).
  const modalDialog = (layer) => { try { return !!layer.closest("dialog:modal"); } catch { return false; } };
  const onPurpose = (layer) => {
    const r = layer.getBoundingClientRect();
    return !!layer.closest("[aria-modal='true'], [data-sonner-toaster]") || modalDialog(layer) || (r.width >= innerWidth * 0.95 && r.height >= innerHeight * 0.95);
  };
  /**
   * A control that something of its own page or window lies over. Miss that
   * taught this: the crest's box in the phone's Home menu moved up over the
   * cross, "Your profile" and "Sign In". They looked perfect and did nothing,
   * and the check below only asked about other bars (review of PR 298,
   * 2026-12-23). Asked at the middle and halfway to each side, so a badge on
   * a corner or a mark on one end passes.
   */
  const coveredInPlace = (el, r, own) => {
    if (el.matches("input[type=radio], input[type=checkbox], input[type=file]") || r.width < 8 || r.height < 8) return null;
    let over = null;
    for (const at of [0.25, 0.5, 0.75]) {
      const x = r.left + r.width * at, y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const cs = getComputedStyle(n);
        const b = n.getBoundingClientRect();
        if ((cs.overflowY !== "visible" && (y < b.top || y > b.bottom)) || (cs.overflowX !== "visible" && (x < b.left || x > b.right))) return null;
      }
      const hit = document.elementFromPoint(x, y);
      if (!hit || el.contains(hit) || hit.contains(el) || hit.closest("label")?.contains(el) || hit.closest("label")?.control === el) return null;
      if (pinnedBy(hit) !== own) return undefined; // a pinned bar is in the way here: ask again elsewhere
      over = hit;
    }
    return `covered: "${label(el)}" lies under "${label(over)}" in its own place, so a tap on it does nothing`;
  };
  /**
   * Every control on the page and in what is open over it, each brought onto
   * the screen first. One folded away in a closed <details> keeps a size and a
   * place, and nobody sees it (/apply's folded notice, 2026-12-23).
   */
  function coveredInPlaces() {
    const from = scrollY;
    const failures = [];
    for (const el of document.querySelectorAll(PRESSABLE)) {
      if (!visible(el) || el.matches(":disabled, [aria-disabled='true']") || el.closest("[aria-hidden='true'], [inert]") || opacityOf(el) < 0.05) continue;
      if (el.checkVisibility && !el.checkVisibility()) continue;
      const own = pinnedBy(el);
      let under;
      for (const at of own ? [0] : [0.5, 0.3, 0.7]) {
        let r = el.getBoundingClientRect();
        if (at) {
          window.scrollTo({ top: scrollY + r.top + r.height / 2 - innerHeight * at, behavior: "instant" });
          r = el.getBoundingClientRect();
        }
        under = coveredInPlace(el, r, own);
        if (under !== undefined) break;
      }
      if (under) failures.push(under);
    }
    window.scrollTo({ top: from, behavior: "instant" });
    return failures;
  }
  function coveredControls() {
    const failures = [];
    for (const el of document.querySelectorAll(PRESSABLE)) {
      if (!visible(el) || el.matches(":disabled, [aria-disabled='true']") || el.closest("[aria-hidden='true'], [inert]")) continue;
      const own = pinnedBy(el);
      if (opacityOf(el) < 0.05) continue;
      const r = el.getBoundingClientRect();
      if (!own) continue;
      // The middle and a point near each end of the long side, then points
      // 3px inside each edge: a bar over more than a few pixels of any edge
      // takes the taps there. Misses that taught this: Scroll to top lay on
      // the left end of the full-width Apply button on phones, the middle was
      // clear, and the check passed (review of PR 280, 2026-12-23); the
      // site's 65px header lay over the top 9px of /fund's Sign and Sections,
      // pinned 56px down, and the middle and ends were clear (2026-12-24).
      const wide = r.width >= r.height;
      const inset = (len) => Math.min(10, len / 4);
      const edge = 3;
      const points = [
        ["middle", r.left + r.width / 2, r.top + r.height / 2],
        [wide ? "left end" : "top end", wide ? r.left + inset(r.width) : r.left + r.width / 2, wide ? r.top + r.height / 2 : r.top + inset(r.height)],
        [wide ? "right end" : "bottom end", wide ? r.right - inset(r.width) : r.left + r.width / 2, wide ? r.top + r.height / 2 : r.bottom - inset(r.height)],
      ];
      if (r.height > edge * 3 && r.width > edge * 3) {
        for (const f of [0.25, 0.5, 0.75]) {
          points.push(["top edge", r.left + r.width * f, r.top + edge], ["bottom edge", r.left + r.width * f, r.bottom - edge]);
        }
        points.push(["left edge", r.left + edge, r.top + r.height / 2], ["right edge", r.right - edge, r.top + r.height / 2]);
      }
      for (const [part, x, y] of points) {
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        // Scrolled out of its own panel: nobody sees it there, so nothing covers it.
        let clipped = false;
        for (let n = el.parentElement; n && own.contains(n) && !clipped; n = n.parentElement) {
          const cs = getComputedStyle(n);
          const b = n.getBoundingClientRect();
          clipped = (cs.overflowY !== "visible" && (y < b.top || y > b.bottom)) || (cs.overflowX !== "visible" && (x < b.left || x > b.right));
        }
        if (clipped) continue;
        const hit = document.elementFromPoint(x, y);
        if (!hit || el.contains(hit) || hit.contains(el) || hit.closest("label")?.control === el) continue;
        const over = pinnedBy(hit);
        if (!over || over === own || over.contains(el) || onPurpose(over)) continue;
        failures.push(`covered: "${label(el)}" sits behind "${label(over)}" at its ${part}, so a tap there lands on that instead`);
        break;
      }
    }
    return failures;
  }

  /**
   * Floating over words: a small pinned thing (a round button, a badge, a
   * progress ring, a pill: 72px tall or less, and no wider than 72px or a
   * third of the screen) lying over words in the page's flow while someone
   * reads down. On a phone it hides the words under it and nothing moves it
   * away. The runner scrolls down to a few depths and asks after each, so a
   * control that shows only when someone scrolls back up passes. Bars and
   * wide buttons are left to the covered check. A pinned wrapper with nothing
   * of its own to see (no fill, border or shadow) is not the thing that
   * floats: what is inside it is, one by one. Misses that taught this: on
   * phones the scroll ring covered words at the right edge and the
   * back-to-top arrow covered filters and card text at the left, on /ally and
   * /tools, and nothing measured either (2026-12-23); a blog post's Share
   * pill and reading ring sat in one bare pinned wrapper 100px tall, which
   * was skipped as too big, so both lay over every line read past them on
   * phones, and the pill only showed up as a 1.69:1 excerpt (2026-12-24).
   */
  /**
   * Words through a gap above a pinned bar: a bar pinned across the screen
   * (nine tenths of its width or more) whose top is below the top of the
   * screen, with the page's words showing in the strip above it where no
   * other pinned layer covers them. They slide past above the bar as the
   * page scrolls, and its edge cuts a line in half. Asked at the same reading
   * depths as floating over words, at every width. Miss that taught this:
   * /fund's sections bar was fixed 56px down on phones, under a 65px header
   * that scrolled away; once it had, a strip of the page's words slid past
   * above the bar, and nothing looked above a pinned bar (2026-12-24).
   */
  function gapAboveBars(rootSel) {
    const root = document.querySelector(rootSel) || document.body;
    const out = [];
    const pinned = [];
    for (const el of document.body.querySelectorAll("*")) {
      if (pinned.some((p) => p.contains(el))) continue;
      const cs = getComputedStyle(el);
      if (cs.position === "fixed" || (cs.position === "sticky" && isStuck(cs, el.getBoundingClientRect()))) pinned.push(el);
    }
    const wordsAt = (under, x, y) => [...under.childNodes].some((n) => {
      if (n.nodeType !== 3 || !n.textContent.trim()) return false;
      const range = document.createRange();
      range.selectNodeContents(n);
      return [...range.getClientRects()].some((q) => x >= q.left && x <= q.right && y >= q.top && y <= q.bottom);
    });
    // A bar is drawn: it paints its own ground across the screen. A pinned
    // wrapper with nothing of its own to see is not one; a bar inside it may
    // be. Miss that taught this: the empty full-width holder of the "new
    // version" notice, 72px down on every page, read as a bar with a gap
    // (first live run, 2026-12-24).
    const painted = (el) => {
      const cs = getComputedStyle(el);
      return (parse(cs.backgroundColor)?.a ?? 0) >= 0.5 || cs.backgroundImage !== "none";
    };
    const bars = [];
    const findBar = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width < innerWidth * 0.9 || r.height < 8) return;
      if (painted(el)) { bars.push(el); return; }
      for (const c of el.children) findBar(c);
    };
    for (const el of pinned) findBar(el);
    for (const bar of bars) {
      const r = bar.getBoundingClientRect();
      if (r.height > innerHeight / 3 || r.top < 3 || r.top > innerHeight / 3) continue;
      if (getComputedStyle(bar).visibility === "hidden" || opacityOf(bar) < 0.05) continue;
      if (bar.closest("[aria-modal='true'], [data-sonner-toaster], [role=dialog], [role=alertdialog]")) continue;
      let words = null;
      for (let y = 1; y < r.top - 1 && !words; y += 3) {
        for (let x = 8; x < innerWidth - 8 && !words; x += 12) {
          const stack = document.elementsFromPoint(x, y);
          // Another pinned layer (a header) lies over this spot: nothing slides past here.
          if (!stack[0] || pinnedBy(stack[0])) continue;
          words = stack.find((under) => root.contains(under) && !pinnedBy(under) && wordsAt(under, x, y)) ?? null;
        }
      }
      if (words) out.push(`gap over words: "${label(words)}" shows in the ${Math.round(r.top)}px above "${label(bar)}", pinned across the screen; pin the bar to the top of the screen, or right under the bar above it`);
    }
    return out;
  }

  function floatingOverWords(rootSel) {
    const root = document.querySelector(rootSel) || document.body;
    const out = [];
    const pinned = [];
    for (const el of document.body.querySelectorAll("*")) {
      if (pinned.some((p) => p.contains(el))) continue;
      const cs = getComputedStyle(el);
      if (cs.position === "fixed" || (cs.position === "sticky" && isStuck(cs, el.getBoundingClientRect()))) pinned.push(el);
    }
    const wordsAt = (under, x, y) => [...under.childNodes].some((n) => {
      if (n.nodeType !== 3 || !n.textContent.trim()) return false;
      const range = document.createRange();
      range.selectNodeContents(n);
      return [...range.getClientRects()].some((q) => x >= q.left && x <= q.right && y >= q.top && y <= q.bottom);
    });
    const floating = [];
    const take = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return;
      if (r.height <= 72 && r.width <= Math.max(72, innerWidth / 3)) { floating.push(el); return; }
      const cs = getComputedStyle(el);
      const bare = !parse(cs.backgroundColor) && cs.backgroundImage === "none" && cs.boxShadow === "none"
        && ["Top", "Right", "Bottom", "Left"].every((side) => !parseFloat(cs[`border${side}Width`]));
      if (bare) for (const c of el.children) take(c);
    };
    for (const el of pinned) take(el);
    for (const el of floating) {
      const r = el.getBoundingClientRect();
      if (getComputedStyle(el).visibility === "hidden" || opacityOf(el) < 0.05) continue;
      if (el.closest("[aria-modal='true'], [data-sonner-toaster], [role=dialog], [role=alertdialog]")) continue;
      // Every 8px across it: a handful of points fell between lines and missed
      // the words a ring sat on (first run, 2026-12-23).
      let words = null;
      for (let x = r.left + 2; x < r.right - 1; x += 8) {
        for (let y = r.top + 2; y < r.bottom - 1; y += 8) {
          if (words || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
          words = document.elementsFromPoint(x, y).find((under) => root.contains(under) && !el.contains(under) && !pinnedBy(under) && wordsAt(under, x, y)) ?? null;
        }
      }
      // A pinned thing with no name is said by its tag and classes. Miss that
      // taught this: seven admin tabs reported a "DIV" on phones, which said
      // nothing about where to look (signed-in walk, 2026-12-25).
      const who = label(el) === el.tagName ? `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 6).join(".")}` : label(el);
      if (words) out.push(`floating over words: "${who}" lies over "${label(words)}" while someone reads down; show it only when it's wanted, or move it clear`);
    }
    return out;
  }

  /**
   * Keys taken: a control inside another control must keep its own Enter and
   * Space. Each inner control gets a keydown; when it is cancelled, the same
   * key is sent again with the outer controls' key handlers set aside. If that
   * one goes through, an outer control took the key, and pressing it on the
   * inner control does nothing. A control with a key handler of its own
   * answers Enter itself, so only Space is tried on it, and only when it is a
   * button or a tick box, which Space presses. Text fields are left out, and
   * Space is not tried on links, which it never presses. Open dialogs and
   * popovers are looked at too. Runs last, because an outer control that
   * takes the key also acts on it. Miss that taught this: Enter on a button
   * inside a quest card opened the guide instead (review of PR 280,
   * 2026-12-23). Misses that taught the rest: a handler on the inner control
   * excused it entirely, and the windows the page opens were never looked in
   * (review of PR 283, 2026-12-23).
   */
  const INNER = "button, a[href], input:not([type=hidden]), select, summary, [role=button], [role=link], [role=checkbox], [role=switch], [role=radio], [role=tab]";
  const TEXT_FIELD = "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=image]):not([type=file]):not([type=color]):not([type=range]), [contenteditable=''], [contenteditable=true], [role=textbox], [role=searchbox]";
  const SPACE_PRESSES = "button, select, summary, input[type=checkbox], input[type=radio], input[type=button], input[type=submit], input[type=reset], [role=button], [role=checkbox], [role=switch], [role=radio], [role=tab]";
  const propsKey = (n) => Object.keys(n).find((key) => key.startsWith("__reactProps$"));
  const reactProps = (n) => {
    const k = propsKey(n);
    return k ? n[k] : null;
  };
  const ownKeys = (n) => { const rp = reactProps(n); return !!(rp && (rp.onKeyDown || rp.onKeyDownCapture)); };
  /** Runs `send` with every key handler above `inner` set aside (React reads them from the node as it dispatches). */
  const withoutOuterKeys = (inner, send) => {
    const kept = [];
    for (let n = inner.parentElement; n; n = n.parentElement) {
      if (!ownKeys(n)) continue;
      const k = propsKey(n);
      kept.push([n, k, n[k]]);
      n[k] = { ...n[k], onKeyDown: undefined, onKeyDownCapture: undefined };
    }
    try { return send(); } finally { for (const [n, k, p] of kept) n[k] = p; }
  };
  function keysTaken(rootSel) {
    const root = document.querySelector(rootSel) || document.body;
    const layers = [...document.querySelectorAll(PORTALED)].filter((el) => !root.contains(el) && visible(el));
    const roots = [root, ...layers.filter((el) => !layers.some((other) => other !== el && other.contains(el)))];
    const failures = [];
    for (const inner of roots.flatMap((r) => [...r.querySelectorAll(INNER)])) {
      if (!inner.isConnected || !visible(inner) || inner.matches(":disabled, [aria-disabled='true']") || inner.matches(TEXT_FIELD) || inner.closest("[aria-hidden='true'], [inert]")) continue;
      // Only where an ancestor listens for keys: elsewhere nothing can take them.
      let outer = null;
      for (let n = inner.parentElement; n && n !== document.body; n = n.parentElement) {
        if (ownKeys(n)) { outer = n; break; }
      }
      if (!outer) continue;
      const own = ownKeys(inner);
      for (const key of ["Enter", " "]) {
        if (key === "Enter" ? own || inner.matches("select") : !inner.matches(SPACE_PRESSES)) continue;
        const send = () => {
          const ev = new KeyboardEvent("keydown", { key, code: key === " " ? "Space" : "Enter", bubbles: true, cancelable: true });
          inner.dispatchEvent(ev);
          return ev.defaultPrevented;
        };
        if (!send() || withoutOuterKeys(inner, send)) continue;
        failures.push(`keys taken: ${key === " " ? "Space" : "Enter"} on "${label(inner)}" is cancelled by "${label(outer)}" around it, so it can't be pressed from the keyboard`);
        break;
      }
    }
    return failures;
  }

  /**
   * Is a pinned bar or button over any of this line? Then some pixels there
   * are the bar's. Its first and last rows of pixels are tried too. Misses
   * that taught this: only the line's middle row was tried, so a line whose
   * lower half ran under a white bar was scored on the bar's white, and good
   * words on a scrim read 1.00:1 (first run, 2026-12-23); a blog post's 4px
   * reading bar, pinned to the top, lay over the top two rows of an excerpt
   * brought up to be measured, between the rows tried, and the worst 5% of
   * its pixels were the bar's green: 1.69:1 for words that read fine
   * (2026-12-24).
   */
  const underBar = (el, line) => [0.03, 0.25, 0.5, 0.75, 0.97].some((f) => [0.5, line.height * 0.1, line.height * 0.5, line.height * 0.9, line.height - 0.5].some((dy) => {
    const hit = document.elementFromPoint(line.left + line.width * f, line.top + dy);
    const over = hit && !el.contains(hit) && !hit.contains(el) && pinnedBy(hit);
    return !!over && !over.contains(el);
  }));
  const onScreen = (l) => l.top >= 0 && l.bottom <= innerHeight && l.left >= 0 && l.right <= innerWidth;
  const seenAt = (l) => l.bottom > 0 && l.top < innerHeight && l.right > 0 && l.left < innerWidth;

  /**
   * Score each line over a picture that this screenshot of the viewport shows
   * whole and clear of pinned bars (taken with those words hidden, their
   * shadows kept), against every pixel under it; a line fails when it misses
   * the bar against the worst 5% of them. Line by line, so a passage taller
   * than a phone's screen is measured a screenful at a time. Miss that taught
   * this: a passage was scored only when all of it was on the screen at once,
   * so a long one never was (review of PR 283, 2026-12-23).
   */
  // Whether the page draws this element now: not faded to nothing, not hidden.
  // A line is measured only while it is drawn. Miss that taught this: the
  // phone's shortcuts button fades away while someone reads down, the pass's
  // first scroll is down, and the one shot that measured its icon showed the
  // painting where the button had been: 2.3:1 on /seasons for a white icon
  // on dark green (2026-12-24).
  const drawnNow = (el) => typeof el.checkVisibility !== "function" ||
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true });
  async function scorePictureShot(b64) {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [img.naturalWidth, img.naturalHeight];
    const cx = canvas.getContext("2d", { willReadFrequently: true });
    cx.drawImage(img, 0, 0);
    const k = img.naturalWidth / innerWidth;
    let measured = 0;
    for (const it of overPictures) {
      it.rects().forEach((l, j) => {
        if (l.clipped) { it.measured.add(j); return; }
        if (it.measured.has(j) || !onScreen(l) || underBar(it.el, l) || !drawnNow(it.el)) return;
        const [x, y, w, h] = [Math.round(l.left * k), Math.round(l.top * k), Math.max(1, Math.round(l.width * k)), Math.max(1, Math.round(l.height * k))];
        const data = cx.getImageData(x, y, w, h).data;
        const ratios = [];
        const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 4000)));
        // An icon is scored only on what lies inside its own control's shape
        // (its box and rounded corners). Miss that taught this: a 52px icon
        // in a 56px round button had its square box's corners outside the
        // circle, on the page's painting, and the button's white icon read
        // 2.4:1 once the button sat over a lighter part of /seasons
        // (2026-12-24).
        let inside = null;
        if (it.kind === "icon" && it.ctl) {
          const c = it.ctl.getBoundingClientRect();
          const rad = Math.min(parseFloat(getComputedStyle(it.ctl).borderTopLeftRadius) || 0, c.width / 2, c.height / 2);
          inside = (px, py) => {
            if (px < c.left || px > c.right || py < c.top || py > c.bottom) return false;
            const cx0 = Math.min(Math.max(px, c.left + rad), c.right - rad);
            const cy0 = Math.min(Math.max(py, c.top + rad), c.bottom - rad);
            return (px - cx0) ** 2 + (py - cy0) ** 2 <= rad * rad;
          };
        }
        for (let yy = 0; yy < h; yy += step) {
          for (let xx = 0; xx < w; xx += step) {
            if (inside && !inside(l.left + xx / k, l.top + yy / k)) continue;
            const o = (yy * w + xx) * 4;
            const px = { r: data[o], g: data[o + 1], b: data[o + 2], a: 1 };
            ratios.push(ratio(blend(it.fg, px), px));
          }
        }
        if (!ratios.length) { it.measured.add(j); measured += 1; return; }
        ratios.sort((a, b) => a - b);
        it.worst = Math.min(it.worst, ratios[Math.floor(ratios.length * 0.05)]);
        it.measured.add(j);
        measured += 1;
      });
    }
    return measured;
  }

  /** Where each line still to measure starts on the page. */
  const pictureLines = () => overPictures.flatMap((it, i) =>
    it.rects().flatMap((l, j) => (it.measured.has(j) || l.clipped ? [] : [{ i, j, top: l.top + scrollY }])));
  /** The pictures with lines still to measure. */
  const picturesLeft = () => overPictures.flatMap((it, i) => (it.rects().some((l, j) => !l.clipped && !it.measured.has(j)) ? [i] : []));
  const bringPicture = (i, block) => overPictures[i].el.scrollIntoView({ block, inline: "center", behavior: "instant" });
  /**
   * Why a passage over a picture could not be measured, judged right after
   * the audit brought it into view by its middle, start and end: its lines
   * on the screen now are never whole there, or always under a pinned bar.
   * Null when none of them shows (a closed panel, a slide off the side), or
   * when an open dialog covers them on purpose: nobody reads them until it
   * closes (United Planet's oath, under its sign-in dialog, 2026-12-23).
   * Miss that taught asking here: asked once at the end, after the last
   * scroll, only the passages on the screen then were reported, and the
   * rest dropped in silence (review of PR 289, 2026-12-23).
   */
  const behindDialog = (el, l) => {
    const layer = pinnedBy(document.elementFromPoint(l.left + l.width / 2, l.top + l.height / 2) ?? el);
    return !!layer && !layer.contains(el) && onPurpose(layer);
  };
  const pictureMissed = (i) => {
    const it = overPictures[i];
    // Not drawn even on the way back up: nobody reads it there, as a closed panel.
    if (!drawnNow(it.el)) return null;
    const left = it.rects().filter((l, j) => !l.clipped && !it.measured.has(j) && seenAt(l));
    if (!left.length || left.every((l) => behindDialog(it.el, l))) return null;
    // A line wider than the screen is never whole on it, whatever lies over its middle.
    const why = left.some((l) => !onScreen(l)) ? "never whole on the screen" : left.some((l) => underBar(it.el, l)) ? "always under a pinned bar" : "never whole on the screen";
    const all = it.rects().filter((l) => !l.clipped).length;
    const part = all > 1 ? `${left.length} of ${all} lines of ${it.who}` : it.who;
    return (it.missed = `not measured: ${part} over a picture, ${why}, so the contrast there is unknown`);
  };
  /** What the measuring found: each passage that missed the bar, and each that pictureMissed named. */
  const pictureFindings = () => overPictures.flatMap((it) => [
    ...(it.worst < it.need ? [`${it.kind} ${it.worst.toFixed(2)} < ${it.need}: ${it.who} (${it.detail}, over a picture)`] : []),
    ...(it.missed ? [it.missed] : []),
  ]);

  window.__audit = { auditPage, snapFocusables, checkActiveFocus, coveredControls, coveredInPlaces, keysTaken, scorePictureShot, pictureLines, picturesLeft, bringPicture, pictureMissed, pictureFindings };
  window.__audit.floatingOverWords = floatingOverWords;
  window.__audit.gapAboveBars = gapAboveBars;
  window.__audit.pictureHidden = (n) => !drawnNow(overPictures[n].el);
  // The page's own scroller: the window, or, when the window can't scroll, the
  // biggest box that scrolls and fills most of the screen. Miss that taught
  // this: the admin is a full-height frame that scrolls an inner box, the
  // passes below scrolled only the window, and so read its first screen three
  // times; the phone's shortcuts button, which steps aside as someone reads
  // down, was reported over seven admin tabs (signed-in walk, 2026-12-25).
  window.__audit.pageScroller = () => {
    const doc = document.scrollingElement || document.documentElement;
    if (doc.scrollHeight > innerHeight + 1) return doc;
    let best = null;
    for (const el of document.querySelectorAll("body *")) {
      if (el.clientHeight < innerHeight * 0.6 || el.scrollHeight <= el.clientHeight + 1) continue;
      const oy = getComputedStyle(el).overflowY;
      if (oy !== "auto" && oy !== "scroll") continue;
      if (!best || el.clientHeight * el.clientWidth > best.clientHeight * best.clientWidth) best = el;
    }
    return best || doc;
  };
  /** Scroll the page's own scroller to y, or to a fraction of the way down (0 to 1). */
  window.__audit.scrollPage = (y, fraction = false) => {
    const sc = window.__audit.pageScroller();
    const top = fraction ? y * (sc.scrollHeight - sc.clientHeight) : y;
    sc.scrollTo({ top: Math.max(0, top), behavior: "instant" });
  };
  window.__audit.scrollsInABox = () => window.__audit.pageScroller() !== (document.scrollingElement || document.documentElement);
}

/**
 * Walk the page so scroll-reveal sections reveal, then return to the top.
 * Each step jumps (behavior: "instant") and waits for the browser to draw
 * twice, because sections reveal as it draws. Miss that taught this: the hub
 * scrolls smoothly, so scrollTo(0, y) every 50ms kept restarting the same
 * glide and reached 76px of an 8,549px page. Sections further down stayed at
 * opacity 0, the checks skipped them, and the story passed; a blank
 * screenshot gave it away (2026-12-22). The walk stops at 40,000px so an
 * endless feed can't hold it; the "not shown" check names what it missed.
 */
export async function revealAll(page) {
  await page.evaluate(async () => {
    const drawn = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    // Far enough for the longest page: /season2 on a phone passed 40,000 px, the
    // old limit, and its last section read as one that never fades in.
    for (let y = 0; y <= Math.min(document.documentElement.scrollHeight, 100_000); y += 300) {
      window.scrollTo({ top: y, behavior: "instant" });
      await drawn();
      await new Promise((r) => setTimeout(r, 50));
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await page.waitForTimeout(800);
  // Let fades still running finish, so text is measured as it rests. Endless
  // animations are left alone (the main-thread check reads those). Miss that
  // taught this: /fund's hero waits on its background images, then fades its
  // buttons in after 600ms; under load the audit read them mid-fade at 2.15:1
  // and then 4.02:1, on buttons that rest at 6.3:1 (2026-10-21).
  await page.evaluate(async () => {
    const finite = (document.getAnimations ? document.getAnimations() : []).filter((a) => {
      const end = a.effect?.getComputedTiming?.().endTime;
      return typeof end === "number" && Number.isFinite(end);
    });
    await Promise.race([
      Promise.all(finite.map((a) => a.finished.catch(() => {}))),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
  });
}

/**
 * Where focus lands after a control that makes itself go away: Cancel on a
 * form, Take back on a card, "Another project" on the check-in question.
 * Focus must land on something, not drop to the page. Each is tapped on a
 * fresh copy of the page (`reset` reloads and replays the story's steps).
 * Miss that taught this: on Week 4's seats stage, Cancel, Take back and
 * "Another project" all left focus on <body>, so a screen reader user lost
 * their place in a long stage (2026-10-15). The progress map's "Close detail"
 * did the same, and inside its focus trap the next Tab then left the map for
 * the page behind it (2026-10-20). The bioregion picker's Clear became a real
 * button (2026-10-21) and goes away with the value it clears.
 */
const GOES_AWAY = [/^Cancel$/, /^Take back/, /^Another project$/, /^Close detail$/, /^Clear bioregion$/];

export async function runFocusReturnChecks(page, rootSel, reset) {
  const out = [];
  for (const name of GOES_AWAY) {
    const button = page.locator(rootSel).getByRole("button", { name }).first();
    if (!(await button.count()) || !(await button.isVisible())) continue;
    await button.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    const where = await page.evaluate((sel) => {
      const a = document.activeElement;
      const root = document.querySelector(sel) || document.body;
      if (!a || a === document.body) return "body";
      return root.contains(a) || !document.querySelector(sel) ? "ok" : "outside";
    }, rootSel);
    if (where !== "ok") out.push(`focus lost: after "${String(name).replace(/[/^$]/g, "")}" focus went to ${where === "body" ? "the page" : "outside the story"}`);
    await reset();
  }
  return out;
}

/** Keys taken (see keysTaken above). Call it last on a page: it can make an outer control act. */
export async function runKeyChecks(page, rootSel) {
  await page.evaluate(installAuditLib);
  return page.evaluate((sel) => window.__audit.keysTaken(sel), rootSel);
}

/**
 * Words over pictures: hide them (their shadows stay), screenshot the
 * screenful each one sits in, and score the pixels under each line. The
 * coordinator's method (2026-12-23); see pictureBehind for the miss.
 *
 * Each is measured a third of the way down the screen, clear of the bars
 * pinned to its top and foot, and never while one lies over it. Miss that
 * taught this: brought to the top of the screen, /fund's heading was measured
 * against the phone's gold buttons over it, and failed at 1.7:1 on a page
 * where it reads fine (first full run, 2026-12-23). One that could not be
 * measured is said, not passed.
 */
// How far the measuring goes on one page: screenshots on the way down, then
// passages brought into view one by one. What lies past either is reported.
const SHOTS_DOWN = 80;
const LEFT_BROUGHT = 40;
async function sampleOverPictures(page) {
  const first = await page.evaluate(() => window.__audit.pictureLines());
  if (!first.length) return [];
  const style = await page.addStyleTag({
    content: [
      "[data-audit-pix], [data-audit-pix] * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-decoration-color: transparent !important; }",
      "[data-audit-pix-icon], [data-audit-pix-icon] * { color: transparent !important; stroke: transparent !important; fill: transparent !important; }",
      // Hit-testing looks for what lies over the words, and passes through
      // words that take no pointer events: over a full-screen picture they
      // read as covered by it, as if a dialog lay over them (review of PR 289,
      // 2026-12-23). While measuring, the words take them.
      "[data-audit-pix], [data-audit-pix-icon] { pointer-events: auto !important; }",
    ].join("\n"),
  });
  const shoot = async () => {
    await settlePictures(page);
    await page.waitForTimeout(150);
    // Fades and slides that a scroll started finish first (endless ones are
    // left alone; at most 1.5s). Miss that taught this: the shortcuts button
    // fades out while someone reads down and back on the way up, and caught
    // mid-fade its white icon read 2.4:1 on the picture showing through it,
    // on a page where it reads fine (first live run of the fade, 2026-12-24).
    await page.evaluate(() => Promise.race([
      Promise.all(document.getAnimations()
        .filter((an) => an.playState === "running" && Number.isFinite(an.effect?.getComputedTiming?.().endTime ?? Infinity))
        .map((an) => an.finished.catch(() => undefined))),
      new Promise((done) => setTimeout(done, 1500)),
    ]));
    const shot = (await page.screenshot({ type: "png" })).toString("base64");
    return page.evaluate((b64) => window.__audit.scorePictureShot(b64), shot);
  };
  // Down the page: the next line still to measure, a third of the way down
  // the screen. Each step goes further down, so a line that can't be measured
  // there costs one screenshot, not a loop.
  let below = -Infinity;
  for (let shots = 0; shots < SHOTS_DOWN; shots++) {
    const next = (await page.evaluate(() => window.__audit.pictureLines()))
      .filter((l) => l.top > below)
      .sort((a, b) => a.top - b.top)[0];
    if (!next) break;
    below = next.top;
    await page.evaluate((y) => window.scrollTo({ top: Math.max(0, y - innerHeight / 3), behavior: "instant" }), next.top);
    await shoot();
  }
  // What is left sits in a box that scrolls on its own, or under a bar there:
  // bring each into view by its middle, its start and its end, and say why
  // right there if it still could not be measured.
  const left = await page.evaluate(() => window.__audit.picturesLeft());
  for (const i of left.slice(0, LEFT_BROUGHT)) {
    let measured = false;
    for (const block of ["center", "start", "end"]) {
      await page.evaluate(([n, b]) => window.__audit.bringPicture(n, b), [i, block]);
      await shoot();
      if (!(await page.evaluate((n) => window.__audit.picturesLeft().includes(n), i))) { measured = true; break; }
    }
    // One the page hides while someone reads down (the phone's shortcuts
    // button) comes back on the way up, as it does for a person.
    if (!measured && (await page.evaluate((n) => window.__audit.pictureHidden(n), i))) {
      await page.evaluate(() => window.scrollBy({ top: -240, behavior: "instant" }));
      await shoot();
      measured = !(await page.evaluate((n) => window.__audit.picturesLeft().includes(n), i));
    }
    if (!measured) await page.evaluate((n) => window.__audit.pictureMissed(n), i);
  }
  const failures = await page.evaluate(() => window.__audit.pictureFindings());
  const unreached = left.length - LEFT_BROUGHT;
  if (unreached > 0) failures.push(`not measured: ${unreached} more passage${unreached === 1 ? "" : "s"} over pictures, past the audit's limit of ${LEFT_BROUGHT} brought into view one by one`);
  await style.evaluate((el) => el.remove());
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  return failures;
}

/**
 * Pictures of ours that never arrive: an image or video request answered by
 * an error, by a page instead of a picture, or not at all. Vite's dev server
 * answers a missing /images/ file with index.html and status 200, so what
 * came back is judged by its type. Requests the page itself drops (a slide
 * moving on) don't count. Miss that taught this: nothing answered /api/img
 * in the harness, so /fund's and /ally's backdrops never loaded and their
 * words passed on a flat colour (review of PR 283, 2026-12-23).
 *
 * Call watchPictures(page) before the page loads, and missingPictures(page)
 * once it is measured. /api/img pictures come from the live site (harness/
 * vite.config.ts), so a run without the network reports each of them here,
 * with the browser's network error.
 */
const watched = new WeakMap();
const NO_ANSWER = "no answer yet";
const pictureName = (url) => {
  try {
    const u = new URL(url);
    const inner = u.pathname === "/api/img" && u.searchParams.get("url");
    return (inner ? `/api/img ${inner}` : u.pathname + u.search).slice(0, 140);
  } catch {
    return url.slice(0, 140);
  }
};
export function watchPictures(page) {
  // gaveUp: requests already waited for once, so no shot waits for them again.
  const w = { missing: new Map(), pending: new Set(), gaveUp: new Set() };
  const ours = (url) => {
    try {
      const u = new URL(url);
      return /(^|\.)regencivics\.earth$/.test(u.hostname) || u.origin === new URL(page.url()).origin;
    } catch {
      return false;
    }
  };
  page.on("request", (req) => {
    if (["image", "media"].includes(req.resourceType()) && ours(req.url())) w.pending.add(req);
  });
  page.on("requestfailed", (req) => {
    if (!w.pending.delete(req)) return;
    const why = req.failure()?.errorText ?? "failed";
    if (!/ERR_ABORTED/.test(why)) w.missing.set(pictureName(req.url()), why);
  });
  page.on("requestfinished", async (req) => {
    if (!w.pending.has(req)) return;
    try {
      const res = await req.response();
      const status = res ? res.status() : 0;
      const type = res ? (res.headers()["content-type"] ?? "").split(";")[0] : "";
      if (status >= 300 && status < 400) return; // a redirect: its next request is watched
      const name = pictureName(req.url());
      if (status >= 400 || !status) w.missing.set(name, status ? String(status) : "no answer");
      else if (/^text\/|json/.test(type)) w.missing.set(name, `a ${type} answer, not a picture`);
      else if (w.missing.get(name) === NO_ANSWER) w.missing.delete(name); // late, but it came
    } catch {
      /* the page closed */
    } finally {
      w.pending.delete(req);
    }
  });
  watched.set(page, w);
}
/**
 * Each picture of ours that never arrived, as findings: an error, a page in
 * its place, or an image request still open when the page is done (videos
 * stream for as long as they play, so only images). Miss that taught the
 * last: a picture that never answered was in neither list, and passed in
 * silence (review of PR 289, 2026-12-23).
 */
export async function missingPictures(page) {
  const w = watched.get(page);
  if (!w) return [];
  // A picture asked for a moment ago gets its chance first (review of PR 301).
  await settlePictures(page);
  const all = new Map(w.missing);
  for (const req of w.pending) if (req.resourceType() === "image") all.set(pictureName(req.url()), NO_ANSWER);
  return [...all].map(([name, why]) => `picture missing: ${name} (${why})`);
}
/** Wait (up to 5s) for pictures still on their way, and for those on the screen to be drawn. */
async function settlePictures(page) {
  const w = watched.get(page);
  // Images only: a video streams for as long as it plays.
  const open = () => (w ? [...w.pending].filter((req) => req.resourceType() === "image" && !w.gaveUp.has(req)) : []);
  for (let t = 0; open().length && t < 50; t++) await page.waitForTimeout(100);
  // One that hasn't answered in 5s won't hold up the next shot as well, and
  // is noted now: the page may be reloaded before it is done, which drops it.
  for (const req of open()) {
    w.gaveUp.add(req);
    w.missing.set(pictureName(req.url()), NO_ANSWER);
  }
  await page.evaluate(() => Promise.race([
    Promise.all([...document.images].filter((img) => {
      const r = img.getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight && r.width > 0 && !img.complete;
    }).map((img) => img.decode().catch(() => {}))),
    new Promise((r) => setTimeout(r, 3000)),
  ]));
}


/** Page-side checks. */
export async function runPageChecks(page, rootSel) {
  await page.evaluate(installAuditLib);
  // Pictures in, before the page is read: one still loading has no size yet.
  await settlePictures(page);
  const failures = await page.evaluate((sel) => window.__audit.auditPage(sel), rootSel);
  failures.push(...(await sampleOverPictures(page)));
  failures.push(...(await page.evaluate(() => window.__audit.coveredInPlaces())));
  // Pinned controls come and go with scrolling (the sticky main button shows
  // after 400px), so look for covered ones at the top, middle and foot.
  for (const at of [0, 0.5, 1]) {
    await page.evaluate((f) => window.__audit.scrollPage(f, true), at);
    await page.waitForTimeout(500);
    failures.push(...(await page.evaluate(() => window.__audit.coveredControls())));
  }
  // Read down the page (the story, in the harness): a quarter, half and three
  // quarters of the way, each reached by scrolling down. At each, look for a
  // gap above a pinned bar (gapAboveBars) and, on a phone, small pinned things
  // over the words (floatingOverWords).
  {
    const phone = (page.viewportSize()?.width ?? 1280) < 768;
    // A page that scrolls inside a box (the admin) is read down that box.
    const inABox = await page.evaluate(() => window.__audit.scrollsInABox());
    const [top, height] = await page.evaluate((sel) => {
      const r = (document.querySelector(sel) || document.body).getBoundingClientRect();
      return [r.top + scrollY, r.height];
    }, rootSel);
    await page.evaluate(([y, box]) => (box ? window.__audit.scrollPage(0) : window.scrollTo({ top: Math.max(0, y), behavior: "instant" })), [top - 400, inABox]);
    await page.waitForTimeout(300);
    // Each pinned thing once, with the first words it was found over.
    const named = new Set();
    for (const at of [0.25, 0.5, 0.75]) {
      await page.evaluate(([y, f, box]) => (box ? window.__audit.scrollPage(f, true) : window.scrollTo({ top: Math.max(0, y), behavior: "instant" })), [top + at * Math.max(0, height - 400), at, inABox]);
      await page.waitForTimeout(600);
      if (phone) {
        for (const f of await page.evaluate((sel) => window.__audit.floatingOverWords(sel), rootSel)) {
          const who = f.slice(0, f.indexOf(" lies over"));
          if (!named.has(who)) { named.add(who); failures.push(f); }
        }
      }
      for (const f of await page.evaluate((sel) => window.__audit.gapAboveBars(sel), rootSel)) {
        const who = f.slice(f.indexOf(" above "));
        if (!named.has(who)) { named.add(who); failures.push(f); }
      }
    }
  }
  await page.evaluate(() => { window.__audit.scrollPage(0); window.scrollTo({ top: 0, behavior: "instant" }); });
  await page.waitForTimeout(100);
  return [...new Set(failures)];
}

/**
 * Keyboard focus: press Tab through the page the way a keyboard user does
 * (:focus-visible only shows for keyboard focus) and check each stop.
 */
export async function runFocusChecks(page, rootSel, maxTabs = 90) {
  await page.evaluate(installAuditLib);
  await page.mouse.move(0, 0);
  // A page can put focus on a field itself (the first one with a problem). Take
  // it off and let the ring fade before the unfocused reading: measured mid-fade,
  // the ring counted as always there, and only its dark outline was judged
  // (three false findings on the SEEDS claim's error states, 2026-12-22).
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.waitForTimeout(300);
  const count = await page.evaluate((sel) => window.__audit.snapFocusables(sel), rootSel);
  if (!count) return [];
  // Start just before the area under test: a focusable marker in front of it,
  // focused after one real Tab so the browser is in keyboard mode. Miss that
  // taught this: tabbing from the top of the harness spent the whole budget
  // on its story links and never reached the story.
  await page.keyboard.press("Tab");
  await page.evaluate((sel) => {
    const root = document.querySelector(sel) || document.body;
    const marker = document.createElement("span");
    marker.tabIndex = 0;
    marker.setAttribute("data-audit-marker", "");
    if (root === document.body) document.body.prepend(marker);
    else root.parentElement.insertBefore(marker, root);
    marker.focus();
  }, rootSel);
  const out = [];
  const seen = new Set();
  let outside = 0;
  for (let i = 0; i < Math.min(maxTabs, count + 15); i++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(160);
    // Let the control's own transitions finish, so its ring is judged as it
    // rests. Miss that taught this: buttons with transition-all fade the
    // site's focus ring in over 200 to 500ms, and the live audit read them
    // mid-fade at 1.6 to 3.0:1 (the search pill, the language switcher,
    // Scroll to top), rings that rest at 8:1 (2026-12-22).
    await page.evaluate(() => {
      const el = document.activeElement;
      const running = el && el.getAnimations ? el.getAnimations().filter((a) => a.playState === "running") : [];
      return Promise.race([Promise.all(running.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 800))]);
    });
    const r = await page.evaluate((sel) => window.__audit.checkActiveFocus(sel), rootSel);
    if (!r) { if (++outside > 25) break; continue; }
    if (r.idx != null) {
      if (seen.has(r.idx)) break;
      seen.add(r.idx);
    }
    if (r.fail) out.push(r.fail);
  }
  await page.evaluate(() => document.querySelector("[data-audit-marker]")?.remove());
  return out;
}
