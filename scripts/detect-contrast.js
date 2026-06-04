/*
 * detect-contrast.js — 色彩對比稽核(WCAG 2.1 AA),量測實際渲染畫面。
 *
 * 標準:
 *   - 文字(§1.4.3):一般 ≥ 4.5:1;大字(≥24px,或 ≥18.66px 且 bold)≥ 3:1
 *   - 圖示 / UI 元件(§1.4.11 Non-text Contrast):≥ 3:1(對相鄰背景)
 *
 * 涵蓋對象:
 *   - 文字葉節點(原本就有)
 *   - icon-font 字符(Material Symbols / Material Icons / FontAwesome / Bootstrap Icons /
 *     MDI / iconfont / 文字內含 PUA 私有區字元 U+E000–U+F8FF)→ 走 3:1
 *   - 內聯 SVG(<svg>):量 fill / stroke 對背景的對比 → 走 3:1
 *
 * 怎麼量「實際渲染」:
 *   - 文字 / icon-font 前景 = getComputedStyle(el).color
 *   - SVG 前景 = 從 SVG 子節點蒐集 fill/stroke(去掉 none/transparent),取最深的一色;
 *     若 SVG 自己沒給 fill,繼承父層的 color(currentColor 行為)
 *   - 背景 = 從元素往上層合成第一個不透明背景(處理 rgba alpha 疊加),
 *     fallback 白色;前景若半透明也先疊到背景上再算
 *   - 背景有圖片 / 漸層 → 無法可靠計算,略過(交給人眼)
 *   - SVG 內含多色 / 漸層 / 圖片 → 略過(無法用單值代表)
 *
 * 怎麼跑:cp 到 /tmp 後 `browse eval /tmp/detect-contrast.js`(同 detect-rwd.js)。
 */
(function detectContrast() {
  function parseColor(str) {
    if (!str) return null;
    str = str.trim();
    if (str === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    var m = str.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    var p = m[1].split(",").map(function (x) { return parseFloat(x); });
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  function chan(v) {
    v = v / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }
  function lum(c) { return 0.2126 * chan(c.r) + 0.7152 * chan(c.g) + 0.0722 * chan(c.b); }
  function ratio(a, b) {
    var l1 = lum(a), l2 = lum(b), hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }
  function over(fg, bg) {
    var a = fg.a;
    return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
  }
  function isVisible(el) {
    var s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity || "1") === 0) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  function effectiveBg(el) {
    var node = el, hasImg = false, stack = [];
    while (node && node.nodeType === 1) {
      var s = getComputedStyle(node);
      if (s.backgroundImage && s.backgroundImage !== "none") hasImg = true;
      var c = parseColor(s.backgroundColor);
      if (c && c.a > 0) stack.push(c); // element→root 順序,最近的在前
      node = node.parentElement;
    }
    var result = { r: 255, g: 255, b: 255, a: 1 }; // fallback 白
    for (var i = stack.length - 1; i >= 0; i--) result = over(stack[i], result);
    return { bg: result, hasImg: hasImg };
  }
  function sel(el) {
    if (el.id) return el.tagName.toLowerCase() + "#" + el.id;
    var s = el.tagName.toLowerCase();
    if (typeof el.className === "string" && el.className.trim()) {
      var c = el.className.trim().split(/\s+/).slice(0, 2).join(".");
      if (c) s += "." + c;
    }
    return s;
  }
  function path(el) {
    var p = [], c = el, i = 0;
    while (c && c.nodeType === 1 && i < 3) { p.unshift(sel(c)); c = c.parentElement; i++; }
    return p.join(" > ");
  }

  // icon-font 偵測:class / font-family 命中常見庫,或文字含 PUA 私有區字元
  var ICON_CLASS_RE = /\b(material-symbols|material-icons|fa-|fas\b|far\b|fab\b|bi-|mdi-|iconfont|icon-)/i;
  var ICON_FONT_RE = /(Material\s*(Symbols|Icons)|FontAwesome|Font\s*Awesome|bootstrap-icons|Material\s*Design\s*Icons|iconfont)/i;
  function isIconFont(el, cs, text) {
    if (ICON_CLASS_RE.test(el.className && el.className.baseVal != null ? el.className.baseVal : (el.className || ""))) return true;
    if (ICON_FONT_RE.test(cs.fontFamily || "")) return true;
    // PUA 私有區(E000–F8FF):Material Symbols ligature 解析後通常仍可讀為文字
    // 但若整段文字幾乎都是 PUA 字元,視為 icon
    if (text) {
      var puaCount = 0;
      for (var i = 0; i < text.length; i++) {
        var cp = text.charCodeAt(i);
        if (cp >= 0xE000 && cp <= 0xF8FF) puaCount++;
      }
      if (puaCount > 0 && puaCount / text.length >= 0.5) return true;
    }
    return false;
  }
  // SVG 蒐集 fill / stroke,回傳「最深的一色」(對 light bg 最保守),或繼承色
  function svgColors(svgEl, inheritedColor) {
    var colors = [], hasGrad = false;
    var nodes = svgEl.querySelectorAll("*");
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i], cs = getComputedStyle(n);
      ["fill", "stroke"].forEach(function (prop) {
        var v = cs[prop];
        if (!v || v === "none" || v === "transparent") return;
        if (v.indexOf("url(") === 0) { hasGrad = true; return; }
        var c = parseColor(v);
        if (c && c.a > 0) colors.push(c);
      });
    }
    // SVG 自己若沒任何 fill/stroke,取繼承色(currentColor 行為)
    if (colors.length === 0 && inheritedColor) {
      var ic = parseColor(inheritedColor);
      if (ic && ic.a > 0) colors.push(ic);
    }
    return { colors: colors, hasGrad: hasGrad };
  }

  var fails = [], checked = 0;
  // ---- Pass 1:文字 + icon-font ----
  Array.prototype.slice.call(document.querySelectorAll("body *")).forEach(function (el) {
    if (el.tagName === "SVG" || el.tagName === "svg") return;  // SVG 走 pass 2
    if (el.children.length > 0) return;                          // 只看葉節點文字
    var text = (el.textContent || "").trim();
    if (!text) return;
    if (!isVisible(el)) return;
    var s = getComputedStyle(el);
    var fg = parseColor(s.color);
    if (!fg) return;
    var eb = effectiveBg(el);
    if (eb.hasImg) return;
    checked++;
    var fgC = fg.a < 1 ? over(fg, eb.bg) : fg;
    var cr = ratio(fgC, eb.bg);
    var icon = isIconFont(el, s, text);
    var fontPx = parseFloat(s.fontSize), wt = parseInt(s.fontWeight, 10) || 400;
    var large = fontPx >= 24 || (fontPx >= 18.66 && wt >= 700);
    var req, kind;
    if (icon)        { req = 3;   kind = "icon-font"; }
    else if (large)  { req = 3;   kind = "large"; }
    else             { req = 4.5; kind = "normal"; }
    if (cr < req - 0.05) {
      fails.push({
        el: path(el),
        text: icon ? "[icon] " + text.slice(0, 12) : text.slice(0, 30),
        ratio: Math.round(cr * 100) / 100,
        required: req,
        size: Math.round(fontPx) + "px" + (wt >= 700 ? " bold" : ""),
        kind: kind,
        fg: "rgb(" + [fgC.r, fgC.g, fgC.b].map(Math.round).join(",") + ")",
        bg: "rgb(" + [eb.bg.r, eb.bg.g, eb.bg.b].map(Math.round).join(",") + ")"
      });
    }
  });
  // ---- Pass 2:內聯 SVG icon(WCAG 1.4.11 ≥ 3:1)----
  Array.prototype.slice.call(document.querySelectorAll("svg")).forEach(function (svg) {
    if (!isVisible(svg)) return;
    var r = svg.getBoundingClientRect();
    // 過濾掉很大的 SVG(可能是圖表 / 插畫,不是 icon);> 96px 邊長視為非 icon
    if (r.width > 96 || r.height > 96) return;
    // aria-hidden 純裝飾 + 純色 logo 仍要量(設計師會在意)
    var parent = svg.parentElement;
    var inherited = parent ? getComputedStyle(parent).color : "rgb(0,0,0)";
    var info = svgColors(svg, inherited);
    if (info.hasGrad) return;            // 漸層/圖案 fill → 略過
    if (info.colors.length === 0) return;
    // 取最「飽和深色」(亮度最低)當代表色 — 對 light bg 最保守
    var rep = info.colors[0], repL = lum(rep);
    for (var i = 1; i < info.colors.length; i++) {
      var L = lum(info.colors[i]);
      if (L < repL) { rep = info.colors[i]; repL = L; }
    }
    var eb = effectiveBg(svg);
    if (eb.hasImg) return;
    checked++;
    var fgC = rep.a < 1 ? over(rep, eb.bg) : rep;
    var cr = ratio(fgC, eb.bg);
    var req = 3;
    if (cr < req - 0.05) {
      fails.push({
        el: path(svg),
        text: "[svg-icon] " + Math.round(r.width) + "×" + Math.round(r.height),
        ratio: Math.round(cr * 100) / 100,
        required: req,
        size: Math.round(r.width) + "×" + Math.round(r.height) + "px",
        kind: "svg-icon",
        fg: "rgb(" + [fgC.r, fgC.g, fgC.b].map(Math.round).join(",") + ")",
        bg: "rgb(" + [eb.bg.r, eb.bg.g, eb.bg.b].map(Math.round).join(",") + ")"
      });
    }
  });
  // 同色同比值去重(整列同款文字只報一次)
  var seen = {}, uniq = [];
  fails.sort(function (a, b) { return a.ratio - b.ratio; });
  fails.forEach(function (f) {
    var k = f.kind + "|" + f.ratio + "|" + f.fg + "|" + f.bg + "|" + f.size;
    if (seen[k]) return;
    seen[k] = 1;
    uniq.push(f);
  });
  return JSON.stringify({ checked: checked, failCount: uniq.length, fails: uniq.slice(0, 25) }, null, 2);
})();
