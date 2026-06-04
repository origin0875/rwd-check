---
name: rwd-check
description: >-
  跨裝置 RWD(響應式)檢查:在手機、平板、電腦三種尺寸把整個網站走一遍,
  自動找出「元件重疊、內容橫向溢出(跑出水平捲軸)、文字被裁切」的地方,
  條列式列給使用者看(含元件位置與截圖),再針對每個問題提出修法候選,
  讓使用者決定要不要修、怎麼修(預設只報告 + 提案,不自動改)。
  Use this whenever someone wants to check responsive layout / RWD across
  phone / tablet / desktop, find overlapping or colliding elements, broken
  mobile layout, horizontal scroll, content overflow, clipped text, or
  "跑版 / 版面在手機上壞掉 / 排版重疊 / breakpoint 沒處理好". Trigger even if
  they don't say "skill" — phrases like 檢查 RWD, 手機版跑版, 元件重疊,
  響應式有問題, responsive check, does this look right on mobile,
  test on different screen sizes, layout breaks on tablet.
  也含**色彩對比稽核(WCAG 2.1 AA)**:量測實際渲染畫面文字對比,找出低於
  4.5:1(一般)/ 3:1(大字)的文字。Trigger on 色彩對比, 對比度, WCAG,
  無障礙, accessibility / color contrast, a11y。
---

# RWD Check — 跨裝置響應式檢查

把網站在**手機 / 平板 / 電腦**尺寸各走一遍,找出三類最惱人的 RWD 問題,**條列給使用者**,再**提修法讓使用者決定**。預設**只報告 + 提案,不自動改** —— 因為怎麼修常是設計取捨,要讓使用者拍板。

偵測類型:
- **重疊(overlap)**:正常排版的相鄰元件框互相相撞
- **橫向溢出(horizontal-overflow)**:內容比螢幕寬、跑出水平捲軸(常是重疊的真正元兇)
- **文字截斷(text-clipped)**:文字被容器切掉 / 爆框
- **疊層溢出(overlay-overflow)**:下拉/日曆/彈窗等 fixed/absolute 浮層被視窗邊緣裁切 —— **只有打開互動元件才測得到**(見 Step 2.5)

> 偵測是**啟發式**的,一定搭配截圖人眼確認。刻意疊放(下拉、modal、sticky、絕對定位)可能被排除或誤列 —— 寧可多列、由人判讀,也不要漏。
> **⚠️ 最大盲區:只測靜態畫面會漏掉「點開才出現」的疊層(下拉/日曆/modal/popover)。務必做 Step 2.5 把它們打開來測。**

---

## Step 0 — 環境準備

1. **驗證請優先用 Chrome MCP**(使用者真實環境,登入態 + cert 都已就緒):
   - 先呼叫 `mcp__Claude_in_Chrome__list_connected_browsers` 確認連線
   - **沒連線就直接請使用者開啟 Chrome 擴充功能**,別自作主張用其他工具
     > 「請打開 Chrome 並點開 Claude in Chrome 擴充功能,看到 connected 後告訴我」
   - 連上之後用:`mcp__Claude_in_Chrome__resize_window` + `mcp__Claude_in_Chrome__javascript_tool`(注入偵測腳本)+ `mcp__Claude_in_Chrome__computer`(screenshot / click / hover)
   - **理由**:Chrome MCP 跑在使用者真實瀏覽器,有他的 cookie / OIDC / token / dev server cert 信任 —— 看到的就是使用者實際看到的。其他工具(preview iframe / headless browse)常常因為 self-signed cert / 缺登入 / 缺 viewport meta 跑出不一致的結果。

2. **Chrome MCP 不可用時的 fallback**(擇一):
   - Claude Preview MCP:`preview_start` → `preview_eval` / `preview_screenshot` / `preview_resize`
     - ⚠️ iframe 不接受 self-signed cert → HTTPS dev server 跑不起來;遇到時請使用者暫時關 cert(rename `cert.crt`),測完恢復
     - iframe **不一定吃 viewport meta** → 設 mobile 後 innerWidth 可能跑出 980 而非 375,得用 `preview_resize` 明確指定 width / height
   - gstack `browse` binary:`browse viewport <WxH>` / `browse goto <url>` / `browse eval /tmp/<script>.js` / `browse screenshot`
     - ⚠️ `browse eval` 只讀 `/tmp` 或專案目錄內檔 → 先 `cp <此 skill>/scripts/detect-rwd.js /tmp/`
     - ⚠️ 不接受 self-signed cert → 同 preview iframe 的問題
   - Playwright / Puppeteer(專案已裝):`page.setViewportSize` + `page.evaluate` + `page.screenshot`
2. **拿到網站 base URL**:dev server 在跑嗎(常見 `http://localhost:5173` 等)?沒有就先請使用者起,或給線上 URL。
3. **確認視窗尺寸**(預設,可調):
   - 手機 `375×812`、平板 `768×1024`、桌機 `1440×900`
   - 使用者若有目標機型(如 iPhone SE 320 寬)就照他的。

---

## Step 1 — 列出要測的頁面(從首頁爬連結)

1. `goto` 首頁,等載入完成。
2. 注入 [`scripts/extract-links.js`](scripts/extract-links.js) 抓**同源連結**,去重去 hash。
3. 把清單列給使用者**確認 / 刪減**:剔除登出、外部、會改資料的頁(如刪除動作),控制在約 **15 頁內**;太多先挑重點頁。
4. **SPA 注意**:若連結是 JS 程式導航(非 `<a href>`)爬不到 → 改請使用者給路徑清單,或讀專案 router 設定(`router`/`routes` 檔)補齊。
5. 需要登入的頁:先確認登入態(cookie / 既有 session),否則會測到登入頁而非目標頁。

---

## Step 2 — 逐頁 × 逐尺寸檢查

對 **每個頁面 × 每個尺寸**:

1. 設定 viewport → `goto` 該頁 → 等載入(網路 idle / load)。
2. **捲到底再捲回頂**,觸發 lazy-load 內容(走勢圖、圖片、無限列表),否則會漏測。
3. 注入 [`scripts/detect-rwd.js`](scripts/detect-rwd.js),收回 JSON(含 `horizontal-overflow` / `overlap` / `text-clipped`)。
4. **截圖存證**(整頁或視窗),檔名帶 `頁面-尺寸`,例 `watchlist-375.png`。
5. 把每頁每尺寸的 JSON + 截圖路徑收集起來。

> 效能提醒:頁數 × 3 尺寸會跑很多次。同一個瀏覽器 session 重複用、不要每次重開。頁數多就分批,並先報重點頁。

---

## Step 2.5 — 測「互動疊層」狀態(別只測靜態畫面!)

> **這是最容易漏的盲區。** 靜態掃描只看「畫面當下長相」,但**下拉選單、日期選擇器、彈窗(modal)、popover、tooltip** 這些**只有點開才存在**的疊層,常常是手機破版的重災區 —— 它們多半 `position:fixed/absolute`,溢出時**不會撐大頁面寬(docW)**,所以 Step 2 的靜態掃描 + `docWidth` 檢查**一定抓不到**。(真實案例:手機版日期選擇器日曆固定 280px,trigger 在 header 右側 → 日曆往右撐出螢幕被裁,但靜態掃 0 問題。)

**做法(重點放在最窄的手機尺寸,溢出最嚴重):**

1. **找出會開疊層的觸發點**,注入 JS 列出來(擇要點開,不必全部):
   ```js
   [...document.querySelectorAll(
     '[aria-haspopup],[aria-expanded],button,[role=button],' +
     '.dropdown,.menu,.select,.picker,[class*=dropdown],[class*=picker],' +
     'input[type=date],select'
   )].filter(el => el.offsetParent !== null)  // 只取可見的
   ```
   也讀畫面語意挑:日期欄、下拉箭頭、「篩選」「設定」「更多」、選單鈕、會彈 modal 的按鈕。
2. **逐一點開** → 等它出現 → 注入 `detect-rwd.js`(已新增 `overlay-overflow`:抓被視窗邊緣裁切的 fixed/absolute 浮層)→ **截圖** → **關掉**(Esc / 點空白)→ 換下一個。
3. 重點檢查每個打開的疊層:**右緣 / 下緣有沒有超出視窗被裁**、內容有沒有爆框。
4. modal / 全螢幕彈窗:檢查內部是否可捲動、按鈕有沒有被切到視窗外。

> 為什麼非做不可:`overlay-overflow` 偵測再強,**疊層沒被打開就不在 DOM/畫面上**,等於沒測。靜態 0 問題 ≠ 真的沒問題 —— 一定要把互動疊層打開來測。

---

## Step 2.6 — 資料密集表格 / 並排元件 的盲區檢查

> **這區是來自實際 QA 修過的 case 反推出來的 checklist。** 靜態掃描不一定報,但常常是「設計師看了一眼就知道擠」的問題。每個 case 都對應一條檢查指令。

### 2.6.1 「並排的兩個元素都會變寬」互擠
**情境**:同一個 flex row,一邊是會變長的數值/長文字,另一邊是固定/min-width 的圖示(走勢圖、sparkline、徽章、燈號)。窄寬下文字被擠到貼到圖示,或圖示被推出去。
**為什麼靜態抓不到**:用 flex+gap 不會「碰撞」(overlap),只會視覺擠壓;doc width 也沒被撐開。
**怎麼測**:
- 找畫面上「橫向 row + 數字/文字 + 旁邊有圖/sparkline/badge」的組合。
- 手機尺寸下,故意拉長那段數值(例 `1,234,567.89` 或長股名)看圖會不會疊到/被擠飛。
- 看 DOM:`flex` 容器內,兩個 child 是否一個用 `text-lg` 一個用固定 `w-16`,且**沒有 `sm:` 斷點縮小**。
**真實案例**:大盤指數卡手機下 `text-lg` 數值 + `w-16` sparkline → 改 `text-sm sm:text-lg` + `w-12 sm:w-24`(MarketIndicesBanner.vue)。

### 2.6.2 寬表格(`min-w-[1380px]+`)裡的關鍵欄被擠
**情境**:處置/選股這種水平捲動表,桌機沒問題,但**名稱/標題欄寫死 `w-[195px]`** 在手機顯得佔比過大;或反而被其他寬欄擠到名稱看不全。
**為什麼靜態抓不到**:整個表本來就 `overflow-x:auto`,溢出是「合法」的,偵測會排除。
**怎麼測**:
- 把表格捲到「最重要的欄」(通常是名稱/代號)在視口內,看它佔幾趴視口寬。
- 手機下 `min-w` 仍維持桌機值 → 整表更長 → 每欄相對視口更小。
- 看 DOM:`<colgroup><col class="w-[195px]" />` 沒有 `md:` 斷點,代表桌機/手機共用。
**真實案例**:DisposalDailyReport 名稱欄 `w-[195px]` → `w-[150px] md:w-[195px]`,表 min-width `1380 → 1335 md:1380`(同步縮)。

### 2.6.3 資料列字級在手機破版
**情境**:`text-[18px]` 在桌機剛好,手機 row 內 5~7 個 cell 並排 + 字級 18 → 漲跌數字、漲跌幅、條件文字疊一起,或撐高列高。
**為什麼靜態抓不到**:每個 cell 各自不溢出、不重疊,但**密度**爆掉。
**怎麼測**:
- 手機尺寸下對 row 整體截圖,看數字、變動%、條件 label 是否塞滿無喘息空間。
- grep `text-\[1[678]px\]` 沒有 `md:` 前綴的 → 是不是手機也要 18?
**真實案例**:Disposal/AttentionPrediction Row 全列 `text-[18px]` → `text-[15px] md:text-[18px]`。

### 2.6.4 固定 px 小元件(徽章/燈號)在手機顯得突兀
**情境**:`min-w-[22px] h-[22px] text-[14px]` 這種寫死 px 的徽章/狀態燈,桌機剛好,手機相對其他被縮過的文字變得**體積過大**或佔太多 row 寬。
**為什麼靜態抓不到**:它本身尺寸正確、不破版,只是視覺**比例**不對。
**怎麼測**:
- 周圍文字字級在 2.6.3 已被縮(18→15)時,**所有 inline 同伴元件**(徽章、燈號、icon)是否也對應縮?
- grep `text-\[1[2-6]px\]` / `min-w-\[\d+px\]` / `h-\[\d+px\]` 在小元件上沒 `md:` 的 → 列出來人眼判斷。
**真實案例**:MustCloseBadge 手機 `font-size:14px`(原 16);TradingPropertyLights `text-[12px] md:text-[14px]` + `min-w/h-[19px] md:[22px]`。

### 2.6.5 改手機把桌機一起改掉(缺斷點 prefix)
**情境**:設計師說「手機這太大」→ 直接把 `text-[18px]` 改 `text-[15px]`,桌機跟著縮了沒人發現。
**怎麼測**:
- 每次有 px 寫死的 class 被改小,**確認 diff 是 `text-[15px] md:text-[18px]` 而非 `text-[15px]`**(或對應 sm:/lg: 斷點)。
- 修完一定**桌機尺寸也重跑一次截圖**對比 main,別只看手機。
**修法原則**:加斷點 prefix,別直接覆寫桌機值。

### 2.6.6 動了 A 元件的字級,沒同步動相鄰 B
**情境**:把名稱 18→15px 後,旁邊的「必關股」徽章還是 16px,看起來反而比名稱大、視覺主從顛倒。
**怎麼測**:
- 縮某個文字後,**列出 DOM 內所有相鄰 inline sibling**(同一個 `<div class="flex">` 內),確認字級層級關係仍對。
- 設計上「徽章字級應該 ≤ 名稱字級」這類關係,改一邊就要檢查另一邊。
**真實案例**:名稱 18→15 後,MustCloseBadge 16→14 同步降一階。

> **總結 checklist(手機 ≤ 768)**:
> 1. flex row 內「文字 + 固定寬圖示」是否都有 `sm:` 斷點?
> 2. 寬表格的關鍵欄 `w-[...]` 是否有 `md:` 斷點?表 `min-w` 是否同步?
> 3. 資料列 `text-[18px]` 之類大字級是否有 `md:` 前綴?
> 4. 徽章/燈號的固定 px 尺寸是否跟著字級縮?
> 5. 改小一個 class 時 — 是覆寫桌機,還是只動手機?
> 6. 改 A 的字級時,DOM 內相鄰 sibling B 的字級是否仍維持應有的主從關係?

---

## Step 2.7 — 其他常見 RWD 盲區 checklist

> 跨產業常見、靜態掃描不易抓的問題。**每個都對應一個快速檢查方式 + 一個常見修法**。手機尺寸是重災區。

### 2.7.1 觸控目標太小(< 44×44px)
**情境**:icon button、icon-only link、表格內的小箭頭/`x`、條件勾選 checkbox 在手機點不到或常點錯隔壁。
**怎麼測**:
- 注入 JS 量手機尺寸下所有 `button / a / [role=button] / input` 的 `getBoundingClientRect()`,列出 `w < 44 || h < 44` 的元素。
- 看真實截圖:相鄰兩個可點區域距離是否 < 8px?
**修法**:加 `min-w-[44px] min-h-[44px]`,或用 `padding` 撐大命中區(可保留視覺尺寸,用 `::before` 擴展 hit area)。WCAG 2.5.5 標準。

### 2.7.2 iOS Safari input 自動 zoom
**情境**:在 iPhone 上點 `<input>` / `<textarea>` / `<select>`,畫面突然 zoom 進去(因為字級 < 16px,iOS 認為太小會自動放大);使用者 zoom 後常常回不到原本 layout。
**怎麼測**:
- grep 所有 input/textarea/select 的 `font-size` 是否 ≥ 16px(或對應 token)。
- 真機 / iOS Simulator 試點輸入框。
**修法**:input 類元件 `font-size: 16px` 起跳(手機尺寸至少),或加 `viewport meta` 含 `maximum-scale=1`(可訪性差,不推)。

### 2.7.3 100vh / min-h-screen 在行動瀏覽器跳動
**情境**:Safari/Chrome mobile 的工具列收合時可視高度會變,`100vh` 算的是「最大高度」,內容底部會被工具列遮;sticky bottom CTA 一捲就跳。
**怎麼測**:
- grep `100vh` / `h-screen` / `min-h-screen`,看是否套在外層容器或 fixed 底部。
- 手機真機開頁面,捲到底看底部是否被瀏覽器工具列吃掉。
**修法**:用 `100dvh`(dynamic viewport height)或 `100svh`(small)。Tailwind: `min-h-dvh` / `h-svh`。

### 2.7.4 safe-area(瀏海 / Home indicator)沒留
**情境**:iPhone X+ 底部 home indicator 蓋住 fixed bottom bar;頂部 notch 切掉 header 左角內容(橫躺更嚴重)。
**怎麼測**:
- 在 iOS Simulator 或真機開,看 fixed `top:0` / `bottom:0` 元件邊緣是否被切。
- 確認 `<meta name="viewport">` 有 `viewport-fit=cover`。
**修法**:`padding-bottom: env(safe-area-inset-bottom)` / `padding-top: env(safe-area-inset-top)`,Tailwind: `pb-[env(safe-area-inset-bottom)]` 或設 token。

### 2.7.5 hover-only 互動(手機不存在)
**情境**:桌機 hover 才出現的工具列 / tooltip / 「更多選項」按鈕,手機完全沒辦法叫出來,功能消失。
**怎麼測**:
- grep `hover:` class、`:hover` CSS、`@mouseenter` event。
- 手機尺寸下,該功能是否還有觸發路徑(長按、明顯按鈕)?
**修法**:手機改成「點擊出現/收起」(toggle),或永遠顯示,或用 `@media (hover: hover)` 包桌機效果。

### 2.7.6 sticky header 堆疊吃掉內容區
**情境**:全站 header 60px + 頁面 sub-tab 48px + 表頭 thead 40px 都 sticky,手機可視內容只剩兩三行。錨點連結滾過去也被擋住。
**怎麼測**:
- 加總所有 `position:sticky` / `position:fixed` 元素在手機尺寸的高度。
- 點頁內錨點看標題是否被遮一半。
**修法**:手機尺寸合併/收合層級(例 sub-tab 改成下拉);錨點目標元素加 `scroll-margin-top: <sticky 高度>`。

### 2.7.7 viewport meta 缺失 / 寫錯
**情境**:整站在手機被縮到 980px 寬等比縮放,字小到看不清楚。或 `user-scalable=no` 鎖死縮放(a11y 違規)。
**怎麼測**:
- 看 `<head>` 是否有 `<meta name="viewport" content="width=device-width, initial-scale=1">`。
- 看是否被加了 `maximum-scale=1, user-scalable=no`(除非真的需要,否則拿掉)。
**修法**:`<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`。

### 2.7.8 長字串 / 英數網址撐爆容器
**情境**:股票代號、英文公司名、URL、hash、長數字在窄容器內不換行,撐破整列導致 horizontal-overflow。
**怎麼測**:
- 偵測報告中,offender 是文字節點 + 內含長英數 → 多半是這個。
- 故意塞長字串測。
**修法**:`overflow-wrap: anywhere` 或 `word-break: break-word`(中英混排比 `break-all` 安全)。

### 2.7.9 flex 子項 `min-width: auto` 撐爆父層
**情境**:`<div class="flex"><div class="flex-1 truncate">長文字</div></div>` 中,`flex-1` 的子項預設 `min-width: auto`,內容撐多寬它就多寬,`truncate` 也沒效。
**怎麼測**:
- 找報告中「flex container 內子項溢出 parent」的 case。
- grep `flex-1` 旁邊沒 `min-w-0`。
**修法**:flex 子項加 `min-w-0`(等於 `min-width: 0`)讓它可以縮。Tailwind 慣用解法。

### 2.7.10 圖片沒設 `aspect-ratio` / `width`+`height`
**情境**:`<img>` 載入前高度 0,載入後撐開,內容跳一下(CLS)。手機網路慢更明顯。
**怎麼測**:
- grep `<img` 沒同時設 `width height` 屬性或 CSS `aspect-ratio`。
- 用 Lighthouse / DevTools Performance 看 CLS 分數。
**修法**:`<img width="800" height="600">` 或 `style="aspect-ratio: 4/3"`,瀏覽器會先保留空間。

### 2.7.11 橫躺(landscape)沒設計
**情境**:手機橫躺後 414×896 變 896×414,header 過高、表單跑掉、鍵盤一彈就沒空間。
**怎麼測**:
- 用 iOS Simulator 旋轉,或設 viewport 896×414 跑 Step 2 一輪。
- 重點看 fixed 元件 + 鍵盤輸入頁。
**修法**:用 `@media (orientation: landscape) and (max-height: 500px)` 對橫躺手機特別處理(縮 header、縮間距)。

### 2.7.12 modal / drawer 內容超出視窗高
**情境**:modal 內容很長,底部「確認」按鈕被推到視窗外,使用者捲不到、按不到。
**怎麼測**:
- 在 Step 2.5 打開 modal,量 modal 高度 vs 視窗高;按鈕是否在可視區內。
- 手機尺寸特別常見。
**修法**:modal body `max-height: 80vh; overflow-y: auto`,footer 用 sticky bottom 固定按鈕在 modal 內。

### 2.7.13 z-index 競態(toast 蓋 modal、modal 蓋下拉)
**情境**:toast 被 modal 遮、modal 被 sticky header 遮、下拉被表格 sticky 遮。
**怎麼測**:
- grep 所有 `z-` class / `z-index` 值,列出來看分層。
- 實際打開疊層觸發。
**修法**:訂 z-index 系統(例:base 0、sticky 10、dropdown 30、modal 50、toast 70),token 化。

> **2.7 快速 checklist**:觸控目標 ≥44 / input ≥16px / `dvh` 不用 `vh` / safe-area / hover 有替代 / sticky 不疊太多 / viewport meta / `min-w-0` 救 flex / 圖有 aspect-ratio / 橫躺測一次 / modal 按鈕摸得到 / z-index 系統化。

---

## Step 2.8 — 工具列「漸進式壓縮」設計(從實戰反推的真正解法)

> **這區整理自實戰修工具列 RWD 的經驗。** 工具列(toolbar)、header 這種「一排很多東西」的場景,Step 2 / 2.5 / 2.6 / 2.7 都不夠用 —— 必須額外思考**元素的壓縮優先順序**。設計師工程師都不一定意識到要這樣設計,因此值得整理。

### 2.8.1 「不能滑動」是個設計需求,不是 bug

`overflow-x: auto` 在工具列上看起來「會動」就是 OK,但**實際 UX 是壞掉的**:
- 使用者不知道有更多內容
- 活動 tab(`.active`)如果在捲動區外,使用者看不到自己在哪
- 篩選按鈕被滑出去 → 功能消失

**鐵則**:工具列空間不夠時,**不要靠捲動**,要靠**壓縮元素**。捲動是表格的事,不是工具列的事。

### 2.8.2 設計壓縮優先序(progressive cascade)

當主要互動區(例:主策略 tab)會被擠到要捲動時,**依重要性反序**逐層壓縮其他元素以讓出空間。

**通用優先序**(可依專案調整):

| 階層 | 壓縮對象 | 對應做法 |
|---|---|---|
| Tier 1 | 操作按鈕的「次要文字」 | 進階篩選 → icon + badge;預設篩選 → 「預設」(縮短文字) |
| Tier 2 | 搜尋等次要輸入區 | 個股搜尋 → 放大鏡 icon |
| Tier 3 | 描述性 label | 「監控對象」label 拿掉、tab 字級再縮 |
| Tier 4(mobile) | 全部 icon-only,header 提供入口 | 工具列搜尋 icon 隱藏,改用 header 的搜尋按鈕 |

每階再縮一點空間,主互動區永遠不會被擠到要捲動。

### 2.8.3 媒體查詢+狀態雙條件(side panel 開不開要考慮)

很多 dashboard 有可收合的側邊欄(sidebar)。**側邊欄開/收會吃掉/釋放 200-400px 空間**,所以同樣的視窗寬度,壓縮需求不同。

**做法**:把側邊欄狀態 reflect 到 DOM 上(例:`.toolbar.sidebar-off`),再用 CSS 同時考慮:

```css
/* sidebar 開時 < 1500 就壓縮;sidebar 收合時可放寬 */
@media screen and (max-width: 1499px) {
  .toolbar:not(.sidebar-off) .filter-text { display: none !important; }
}
/* 真的太窄(< 1100)不論 sidebar 都壓縮 */
@media screen and (max-width: 1099px) {
  .toolbar .filter-text { display: none !important; }
}
```

**寫的順序**:
1. 先寫「兩個條件都要才壓縮」的窄條件(sidebar 收合時有更多空間)
2. 再寫「絕對窄,不論 sidebar 都壓縮」的更窄條件

### 2.8.4 雙跨度文字 + CSS 隱藏一段 = 動態縮短文字

當「預設篩選」要在某個斷點縮成「預設」,純 CSS 沒辦法截斷文字字面。做法是把 template 拆成兩段:

```vue
<span class="filter-btn-text">
  <span class="ft-short">預設</span><span class="ft-rest">篩選</span>
</span>
```

```css
@media (max-width: 1499px) {
  .ft-rest { display: none; } /* 只顯示「預設」 */
}
```

比起 JS / Vue 控制更乾淨、不耗 reactive。但需要設計師同意動模板。

### 2.8.5 真實寬度測試清單(別只看 320/768/1440 三點)

工具列問題常在「中間寬度」爆掉。**重點測試這些尺寸**(實戰找到 bug 的點):

| 尺寸 | 為什麼測這個 |
|---|---|
| **320** | iPhone SE — 最小常見手機 |
| **375** | 標準手機 — iPhone 預設 |
| **480** | 大手機 / phablet 邊界 |
| **640** | tab/小平板 — 常見斷點 |
| **768** | 標準平板 — iPad mini |
| **820** | iPad portrait — 中等平板 |
| **1024** | iPad landscape / 小筆電 |
| **1212** | 中等視窗(實戰常爆) |
| **1280** | 標準筆電基準 |
| **1366** | 1366×768 老筆電 |
| **1440** | MacBook 14" 預設 |
| **1500** | 中間斷點(實戰常爆) |
| **1600** | 寬螢幕基準 |
| **1920** | Full HD |

特別注意**自訂斷點附近**(例如 1280±20、1500±20),最容易被裁切到。

### 2.8.6 預設藏 icon 的陷阱

很多 CSS 把 button 上的 icon 預設 `display: none`,只在 mobile media query 中 `display: inline-flex`。當你想在「中間寬度」也用 icon 模式,**忘記在新 media query 加 `display: inline-flex`** 就會出現「按鈕有底色但中空」的災難:

```css
/* 預設 */
.action-btn .icon { display: none; }
/* mobile */
@media (max-width: 768px) {
  .action-btn .icon { display: inline-flex; }
}
/* ⚠️ 中間寬度新加的規則必須也補上 display 才會顯示 */
@media (min-width: 769px) and (max-width: 1499px) {
  .action-btn .text { display: none; }
  .action-btn .icon { display: inline-flex !important; } /* ← 不能漏 */
}
```

**檢查**:每次新增「隱藏文字、改用 icon」的規則時,grep 一次該 icon 在哪些 media query 被藏起來,確認新規則 explicit 打開。

### 2.8.7 絕對置中元素 + 右側元素 撞擊

`.strategy-buttons { position: absolute; left: 50%; transform: translateX(-50%); }` 這種「絕對置中在 header 中間」的做法,在右側元素變寬時會撞上。

**做法**:在某個斷點以下改成 flex 排列,讓元素參與 layout:

```css
.strategy-buttons {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
}
@media (max-width: 1500px) {
  .strategy-buttons {
    position: static;
    transform: none;
    margin: 0 auto;
  }
}
```

**斷點怎麼挑**:量「右側元素總寬度」+ 「絕對置中元素自身寬度」+ 「左側 logo 寬」,大概在這個總和邊界附近就是該切換的點。實戰測一次最準。

### 2.8.8 絕對定位的 overlay 文字需要不透明底

`<div class="trend-val-panel" style="position:absolute;top:0;z-index:20">` 這種疊在圖表 / 影片 / 圖片之上的標籤,**沒加背景**的話,底下動態內容(echarts 線條、滾動的圖)會從文字縫隙透出,看起來文字「被擋住」。

**做法**:加 `background: var(--chart-bg)` 或半透明黑底 `background: rgba(0,0,0,0.6)`。對 echarts 還要記得設 `grid.top` 預留出文字所佔高度。

### 2.8.9 浮動 badge 在窄寬度突出 toolbar 邊界

`.filter-badge { position: absolute; top: -8px; right: -8px }` 在桌機沒問題(button 周圍有空間),手機 toolbar 把 button 貼齊 header 下緣時,badge 的 `top: -8px` 就**戳到 header 區域**。

**做法**:手機把 badge 縮小 + offset 收回來:

```css
@media (max-width: 768px) {
  .filter-badge {
    top: -4px; right: -4px;
    min-width: 14px; height: 14px; /* 從 18 縮到 14 */
  }
}
```

### 2.8.10 中文 label 在窄 flex container 變直書

`<label>監控對象</label>` 在 flex container 縮窄到單字寬時,中文會**每個字一行**變成直書,佔垂直空間。

**做法**:`white-space: nowrap; flex-shrink: 0;` 二選一或合用。多數情況加 `nowrap` 就好,讓 label 整體當不可拆的單位。

```css
.tool-group label,
.search-label-desktop,
.strategy-tabs .label {
  white-space: nowrap;
  flex-shrink: 0;
}
```

### 2.8.11 不存在的 SvgIcon name 變透明洞

template 寫 `<SvgIcon name="refresh" />`,但 SvgIcon component 的 icon map 裡沒有 `refresh` → 不報錯,直接渲染空節點。佔位但無內容,使用者看到「按鈕裡有空隙」。

**檢查**:每個 SvgIcon 的 name 確認在 SvgIcon component 的 map 內。沒有的話補一個 path。

### 2.8.12 修法心法:每個斷點測,別憑感覺

工具列 RWD 問題的常見錯誤是「設一個 768 斷點就以為搞定」。實戰:**從 1600 慢慢拖到 320**,每 50-100px 觀察一次。每發現一處撞擊就記錄寬度,再回頭設斷點。

> **這比一次寫 4 個 tier 然後猜哪裡會壞快多了。**

### 2.8.13 整理快速 checklist(2.8 區)

- [ ] toolbar 內**不允許橫向捲動**,需要時改壓縮元素
- [ ] 想清楚「**壓縮優先序**」(主互動最後壓,次要先壓)
- [ ] **side panel 開/收**狀態加進 toolbar 的 class,讓 CSS 雙條件判斷
- [ ] 長文字需要動態縮短時,**template 拆兩段**用 CSS 控制
- [ ] **真實寬度多測**:重點 1212 / 1280 / 1500 中間區
- [ ] 新加 icon-only 規則時,記得 **explicit `display: inline-flex`** 打開原本藏的 icon
- [ ] **絕對置中元素**在窄寬度改 flex 排列,避免撞右側
- [ ] **overlay 文字**要有不透明底,避免下層內容透出
- [ ] **浮動 badge offset 在手機要縮**,避免戳出邊界
- [ ] **中文 label** 全部加 `white-space: nowrap`
- [ ] **SvgIcon name** 在 component 的 icon map 都有對應

---

## Step 3 — 條列式報告(給使用者看)

彙整成清楚的清單。**用這個結構**(按 頁面 → 尺寸 → 問題分組,只列「有問題」的):

```
# RWD 檢查報告

## 📱 /watchlist
### 手機 375
1. ⚠️ 橫向溢出 — 頁面寬 432px > 視窗 375px
   - 元兇:div.stock-table > tr.row(寬 432px,右緣 432)
   - 截圖:watchlist-375.png
2. 🔻 元件重疊(2 組)
   - a: div.price  ✕  b: div.change(重疊 48×20px)
### 平板 768
   ✅ 無問題

## 📱 /stock/2330
...
```

- 每筆標：**類型 + 出問題的尺寸 + 元件位置(selector/path)+ 數據(溢出多少 / 重疊多少 px)+ 截圖**。
- 沒問題的頁/尺寸標 ✅,讓使用者知道有測到。
- 最後給**總表**:幾頁、各尺寸各幾個問題,哪個尺寸最慘。

---

## Step 4 — 提出修法,讓使用者決定(不自動改)

1. 對每個問題,從 [`references/common-fixes.md`](references/common-fixes.md) 對應 1–2 個**候選修法**(先看截圖確認主因再選)。
2. **不要自動改**。把問題 + 候選修法列給使用者,問他要怎麼處理。用 AskUserQuestion 或清楚的選項,例如:
   - 「這 5 個問題,要我全修 / 只修橫向溢出(最影響體驗)/ 你逐個指定?」
   - 對單一問題:「`/watchlist` 表格溢出,可以 (A) 外層包 `overflow-x:auto` 捲動 (B) 收欄寬 + `table-layout:fixed`。你要哪個?」
3. 使用者拍板後才動手,且**只動樣式/RWD 層,不碰資料/邏輯**(若不確定邊界,參考 `ui-reskin-collab` skill)。
4. 修完**重跑 Step 2 該頁該尺寸**,看截圖 + 偵測確認修好、沒回歸。

---

## 判讀注意(降低誤報)

- **以截圖為準**。偵測給的是線索,不是判決。
- **靜態 0 問題 ≠ 沒問題**:互動疊層(下拉/日曆/modal/popover/tooltip)沒打開就測不到 → 一定要做 Step 2.5。
- 刻意的疊放(下拉選單、modal、sticky header、absolute 浮層)偵測已盡量排除,但仍可能誤列 → 看截圖確認。
- 同一元件在多尺寸都報 → 多半是同一個根因(常是寫死的固定寬度)。先修根因,別逐筆當獨立問題。
- 橫向溢出優先修:它常是「重疊」「截字」的源頭,修掉溢出後其他問題常一起消失。

---

---

## 附加:色彩對比稽核(WCAG 2.1 AA)— 含 icon / SVG

使用者要求「色彩對比 / 對比度 / WCAG / 無障礙 / accessibility contrast」時,跑這個。**量測實際渲染畫面**的文字 **+ 圖示**對比。

**標準**:
- **文字(§1.4.3)**:一般 ≥ **4.5:1**;大字(≥24px,或 ≥18.66px 且 bold)≥ **3:1**
- **圖示 / UI 元件(§1.4.11 Non-text Contrast)**:≥ **3:1** 對相鄰背景

**涵蓋對象**(同一支腳本一次跑完):
1. 文字葉節點 → 走 4.5:1(或大字 3:1)
2. **icon-font 字符** — Material Symbols / Material Icons / FontAwesome / Bootstrap Icons / MDI / iconfont,或文字含 PUA 私有區字元(U+E000–F8FF)→ 走 **3:1**
3. **內聯 SVG icon** — `<svg>` 邊長 ≤ 96px 視為 icon;蒐集所有子節點的 `fill` / `stroke`(去掉 none / transparent / url-gradient),取**亮度最低**的代表色對背景算 → 走 **3:1**;沒給 fill 的吃 `currentColor`(繼承父層 `color`)

**怎麼跑**:同 RWD —— `cp <此 skill>/scripts/detect-contrast.js /tmp/ && browse eval /tmp/detect-contrast.js`(或 preview_eval / page.evaluate)。回傳 JSON:`checked` / `failCount` / `fails[]`,每筆含 `kind`(`normal` / `large` / `icon-font` / `svg-icon`)/ `ratio` / `required` / `fg` / `bg` / `size` / `text`(SVG 是尺寸字串,icon-font 加 `[icon]` 前綴)/ `el`(selector path)。

**它怎麼量「實際渲染」**:
- 文字 / icon-font 前景 = `getComputedStyle(el).color`
- SVG 前景 = 子節點 `fill`/`stroke` 蒐集後取最深一色(對 light bg 最保守);沒 fill 走繼承色
- 背景 = 從元素往上層**合成**第一個不透明背景(處理 rgba alpha 疊加);前景半透明先疊上去再算
- 背景有圖 / 漸層、SVG 用 gradient / pattern → **略過**(無法可靠單值化,交給人眼)
- 過大的 SVG(> 96px 任一邊)視為圖表 / 插畫不是 icon → **略過**

**判讀 + 提修法(都動 token,屬設計師領地)**:
- **白字 + 飽和漲跌底**(白字壓 `stock-up` 紅 / `stock-down` 綠):常 3:1 上下、不過 4.5。修法:底色加深、文字改非純白、或該文字若 ≥18.66px bold 只需 3:1。
- **過暗的次要文字**(muted token 壓深底):常 3.5~4.4。修法:token 調亮一階。
- **狀態燈號 / icon 在深底**(資券期權燈號、status indicator):icon fill 顏色不夠飽和、低於 3:1 → 看不到。修法:燈號顏色加飽和、inactive 給邊框、或一律 ≥ 3:1 的 token。
- **outline icon(線稿圖示)細描邊**:`stroke` 顏色淡 + 細線寬,對比常爆掉。修法:加 `stroke-width`,或 stroke 顏色加深,或改 solid fill。
- **disabled / 次級按鈕的 icon**:用 `opacity: 0.4` 配深底,有效對比可能 < 2:1。修法:用顏色 token 表達 disabled,而非 opacity。
- 對比與視窗尺寸無關 → **每頁跑一個尺寸即可**,不必三尺寸。但**互動疊層內的 icon**(下拉、modal 按鈕)記得在 Step 2.5 打開後再跑一次。

**⚠️ 最大盲區:互動狀態下的文字漏掉**(與 RWD Step 2.5 同性質)
對比偵測腳本**只能掃描當下 DOM 裡可見的元素**。下列東西平常不在 DOM,不開就測不到:
- Modal / Dialog(`v-if` / `*ngIf` 條件 render,關閉時 DOM 不存在)
- 下拉選單、日期選擇器、Popover、Tooltip(只在點開/hover 時 render)
- Toast / 通知、Snackbar(顯示時才插入)
- Tabs 切換後才顯示的 panel、Accordion 展開後的內文
- **Active / Hover / Focus / Disabled / Selected 狀態**(active 群組常出現「白底白字、深底深字」這種非預設色對比災難)

**做法(必做,不要跳過)**:
1. **走完靜態頁** → 跑一次 detect-contrast.js
2. **逐一打開所有互動疊層**(同 RWD Step 2.5 的清單)→ 每個都跑一次 detect-contrast.js
3. **觸發各種狀態**:在列表/分頁/標籤頁裡點一個 active、hover 一個按鈕、focus 一個輸入框、disable 一個元件 → 跑掃描
4. 報告把「開啟 modal X 後新增的失敗」獨立列出,讓 user 知道哪些是靜態狀態、哪些是互動狀態
5. **修完之後重跑** = 把每個對應的互動疊層再打開掃一次,不是只測靜態

**為什麼非做不可**:真實案例 — 某管理 dialog 的「active 群組名稱」是深字 #2c2c2c 壓在深藍底 #1a5c8a,對比 1.96:1。靜態掃描完全找不到(modal 沒開),user 截圖丟出來才發現。教訓:**靜態 0 失敗 ≠ 沒對比問題**。

**注意**:跟漲跌方向一樣,改的是 design token(顏色),不是邏輯;改完重跑確認 + 看畫面沒走鐘。

---

## 一句話總結

**驗證一律用 Chrome MCP(沒連就請使用者開擴充)** → 手機/平板/桌機各走一遍 → 注入偵測抓「重疊 / 橫向溢出 / 截字」+ 截圖 → 打開互動疊層(下拉/日曆/modal)再測一次(Step 2.5,最易漏)→ 條列報告 → 提修法候選 → 使用者決定才動手、且只動樣式不碰邏輯 → 修完重測確認。工具列 / header 這種一排很多元件的場景,**用 Step 2.8 設計「漸進式壓縮」**,避免靠 overflow-x:auto 偷渡;side panel 開/收狀態要 reflect 到 DOM 讓 CSS 雙條件判斷。另可加跑**色彩對比稽核(WCAG 2.1 AA + 1.4.11)**:量實際渲染對比,**文字 + icon-font + 內聯 SVG icon 一次涵蓋**,找低於 4.5:1(文字)/ 3:1(大字 / icon / SVG)的元件 — **同樣要打開每個 modal/dropdown/狀態再掃一次**,不是只測靜態。
