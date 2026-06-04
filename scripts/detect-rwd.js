/*
 * detect-rwd.js — 在頁面內偵測 RWD 問題,回傳 JSON 字串。
 *
 * 偵測四類:
 *   1. horizontal-overflow  頁面比視窗寬(出現水平捲軸),列出超出右緣的元件
 *   1b. overlay-overflow    fixed/absolute 浮層(下拉/日曆/popover/modal/tooltip)被視窗邊緣裁切;
 *                           這類不撐大 docW,需先「打開」互動元件才測得到(見 SKILL.md Step 2.5)
 *   2. overlap              正常流(static/relative)的同層兄弟元件互相重疊
 *   3. text-clipped         文字被容器裁切(scrollWidth/Height 超過 client 且 overflow hidden/ellipsis)
 *
 * 怎麼跑:
 *   - gstack browse:   browse eval <此檔路徑>        （回傳最後表達式的值）
 *   - Claude Preview:  preview_eval 把整段內容當 code 丟進去
 *   - Playwright:      page.evaluate(() => { <貼上 IIFE 內容> })
 *
 * 注意:這是「啟發式」偵測,刻意疊放(下拉/modal/sticky/absolute)會被排除或誤列,
 *       一定要搭配截圖人眼確認。寧可多列、由人判讀,也不要漏。
 *
 * 已排除的常見誤報:
 *   - SVG 內部元素(rect/path/circle…)— 它們本來就疊著組成 icon
 *   - sr-only / 視覺隱藏元素(縮成 1px 給螢幕報讀器)
 *   - 太小的元件(< 8px)— icon 內部雜訊
 */
(function detectRWD() {
  var vw = window.innerWidth, vh = window.innerHeight;
  var docW = document.documentElement.scrollWidth;
  var issues = [];

  // 在 <svg> 內部的繪圖元素(rect/path/g…)要排除,但保留 <svg> 本身當一個整體
  function inSvg(el) {
    return !!(el.closest && el.closest("svg") && el.tagName.toLowerCase() !== "svg");
  }

  // 非視覺結構元素:<colgroup>/<col> 定義表格欄寬,沒有真正的視覺框,
  // 但 getBoundingClientRect 會回整個 table 的範圍 → 誤判成跟 thead/tbody 重疊。
  function isStructural(el) {
    var t = el.tagName.toLowerCase();
    return t === "colgroup" || t === "col";
  }

  // sr-only / 視覺隱藏:Tailwind sr-only、或被 clip 成 1px 的無障礙文字
  function isSrOnly(el) {
    if (typeof el.className === "string" && /\bsr-only\b/.test(el.className)) return true;
    // 1px clip 技巧:極小尺寸但有內容
    if (el.clientWidth <= 1 || el.clientHeight <= 1) return true;
    return false;
  }

  function isVisible(el) {
    var s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity || "1") === 0) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function shortSel(el) {
    if (el.id) return el.tagName.toLowerCase() + "#" + el.id;
    var s = el.tagName.toLowerCase();
    if (typeof el.className === "string" && el.className.trim()) {
      var c = el.className.trim().split(/\s+/).slice(0, 2).join(".");
      if (c) s += "." + c;
    }
    return s;
  }

  function domPath(el) {
    var parts = [], cur = el, i = 0;
    while (cur && cur.nodeType === 1 && i < 4) {
      parts.unshift(shortSel(cur));
      cur = cur.parentElement;
      i++;
    }
    return parts.join(" > ");
  }

  // 候選元素:可見、非 SVG 內部
  var all = Array.prototype.slice.call(document.querySelectorAll("body *")).filter(function (el) {
    return !inSvg(el) && !isStructural(el) && isVisible(el);
  });

  // 1) 橫向溢出
  if (docW > vw + 1) {
    var offenders = [];
    all.forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.right > vw + 2 && r.width < docW - 1) {
        offenders.push({ el: domPath(el), right: Math.round(r.right), width: Math.round(r.width) });
      }
    });
    offenders.sort(function (a, b) { return b.right - a.right; });
    // 忽略 ≤17px 的微溢出(多半是捲軸寬度造成)且找不到具體元兇時 — 避免捲軸誤報
    if (docW - vw > 17 || offenders.length > 0) {
      issues.push({
        type: "horizontal-overflow",
        detail: "頁面寬 " + docW + "px > 視窗 " + vw + "px,出現水平捲軸",
        offenders: offenders.slice(0, 8)
      });
    }
  }

  // 1b) 疊層溢出:fixed/absolute 浮層(下拉/日曆/popover/modal/tooltip)被視窗邊緣裁切。
  //     這類元素不在正常流、溢出不會撐大 docW,所以上面的 docW 檢查抓不到 —— 必須獨立掃。
  //     ⚠️ 前提:互動疊層要先「打開」才會在畫面上(見 SKILL.md Step 2.5)。
  var overlayOffenders = [];
  all.forEach(function (el) {
    var pos = getComputedStyle(el).position;
    if (pos !== "fixed" && pos !== "absolute") return;
    var r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 20) return; // 太小的不算
    // 「起點在畫面內、邊緣超出視窗」= 被裁(部分可見)。完全在畫面外(off-canvas 選單)不算。
    var cutRight = r.left < vw - 8 && r.right > vw + 2;
    var cutLeft = r.right > 8 && r.left < -2;
    var cutBottom = r.top < vh - 8 && r.bottom > vh + 2 && r.height < vh; // 比視窗高的長內容不算
    if (cutRight || cutLeft || cutBottom) {
      overlayOffenders.push({
        el: domPath(el),
        rect: Math.round(r.left) + "," + Math.round(r.top) + " " + Math.round(r.width) + "x" + Math.round(r.height),
        cut: cutRight ? "右緣" : cutLeft ? "左緣" : "下緣"
      });
    }
  });
  if (overlayOffenders.length) {
    issues.push({
      type: "overlay-overflow",
      detail: "浮層/下拉超出視窗邊緣被裁(需先開啟互動元件才測得到)",
      offenders: overlayOffenders.slice(0, 8)
    });
  }

  // 2) 文字截斷(只看葉節點文字元素,排除 sr-only)
  all.forEach(function (el) {
    if (el.children.length > 0) return;
    if (isSrOnly(el)) return;
    var text = (el.textContent || "").trim();
    if (!text) return;
    var s = getComputedStyle(el);
    // 故意的截斷不算 bug:單行省略號(text-overflow:ellipsis)或多行 clamp(-webkit-line-clamp)
    // 使用者看得到「…」知道被截,屬設計而非破版。只抓「沒有省略號卻被 overflow 切掉」的真截斷。
    var lineClamp = s.getPropertyValue("-webkit-line-clamp") || s.webkitLineClamp || "none";
    var intentional = s.textOverflow === "ellipsis" || (lineClamp && lineClamp !== "none");
    if (intentional) return;
    var hidX = s.overflowX === "hidden" || s.overflow === "hidden";
    var hidY = s.overflowY === "hidden" || s.overflow === "hidden";
    var clipped = (el.scrollWidth > el.clientWidth + 2 && hidX) || (el.scrollHeight > el.clientHeight + 2 && hidY);
    if (clipped) {
      issues.push({
        type: "text-clipped",
        el: domPath(el),
        text: text.slice(0, 40),
        detail: "scrollW " + el.scrollWidth + " > clientW " + el.clientWidth
      });
    }
  });

  // 3) 元件重疊(同層 in-flow 兄弟,排除 SVG / 太小元件)
  function overlap(a, b) {
    var ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    var oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return { ox: ox, oy: oy, area: ox * oy };
  }
  var MIN = 8; // 小於 8px 的元件不參與(多半是 icon 內部雜訊)
  var parents = new Set();
  all.forEach(function (el) {
    var p = el.parentElement;
    if (p && p.tagName.toLowerCase() !== "svg" && !inSvg(p)) parents.add(p);
  });
  var overlaps = [];
  var seen = {};
  parents.forEach(function (parent) {
    var kids = Array.prototype.slice.call(parent.children).filter(function (el) {
      if (inSvg(el) || isStructural(el)) return false;
      if (!isVisible(el)) return false;
      var r = el.getBoundingClientRect();
      if (r.width < MIN || r.height < MIN) return false;
      var pos = getComputedStyle(el).position;
      return pos === "static" || pos === "relative"; // 跳過刻意疊放
    });
    for (var i = 0; i < kids.length; i++) {
      for (var j = i + 1; j < kids.length; j++) {
        var ra = kids[i].getBoundingClientRect(), rb = kids[j].getBoundingClientRect();
        var o = overlap(ra, rb);
        var minArea = Math.min(ra.width * ra.height, rb.width * rb.height);
        if (o.ox > 2 && o.oy > 2 && minArea > 0 && o.area > 0.15 * minArea) {
          var pa = domPath(kids[i]), pb = domPath(kids[j]);
          var key = pa + "|" + pb;
          if (seen[key]) continue;
          seen[key] = 1;
          overlaps.push({ a: pa, b: pb, overlap: Math.round(o.ox) + "×" + Math.round(o.oy) + "px" });
        }
      }
    }
  });
  if (overlaps.length) {
    issues.push({ type: "overlap", count: overlaps.length, pairs: overlaps.slice(0, 12) });
  }

  return JSON.stringify({ viewport: vw + "x" + vh, docWidth: docW, issueCount: issues.length, issues: issues }, null, 2);
})();
