/*
 * extract-links.js — 抓出當前頁面所有「同源」連結(去重、去 hash),回傳 JSON 陣列。
 * 用於從首頁爬出要檢查的頁面清單。
 *
 * 怎麼跑:同 detect-rwd.js(browse eval / preview_eval / page.evaluate)。
 * SPA 注意:vue-router / react-router 通常會 render <a href>,抓得到;
 *           若連結是按鈕觸發的程式導航(非 <a>),爬不到 —— 那就改請 user 給清單,
 *           或讀專案 router 設定。
 */
(function extractLinks() {
  var origin = location.origin;
  var set = {};
  Array.prototype.slice.call(document.querySelectorAll("a[href]")).forEach(function (a) {
    try {
      var u = new URL(a.getAttribute("href"), location.href);
      if (u.origin !== origin) return;          // 外部連結跳過
      u.hash = "";                                // 去掉 #anchor
      var path = u.pathname + u.search;
      if (path) set[path] = true;
    } catch (e) {}
  });
  return JSON.stringify(Object.keys(set).sort());
})();
