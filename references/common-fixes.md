# 常見 RWD 問題 → 修法對照

> 給使用者選的「候選解法」。每個問題通常有 1–2 個主因。先看截圖確認,再挑修法。
> 全部都是視覺/樣式層的修法 —— 不該為了修 RWD 去動資料/邏輯。

## A. 橫向溢出(horizontal-overflow,頁面跑出水平捲軸)

最常見、也最該優先修(它常是「重疊」的真正元兇)。

| 可能主因 | 怎麼確認 | 修法 |
| --- | --- | --- |
| 寫死的固定寬度 `width: 400px` / `min-width` 大於螢幕 | 偵測報的 offender 元件寬度 > 視窗寬 | 改 `max-width: 100%` / `width: 100%`,或 `min-width: 0` |
| 長字串 / 網址 / 數字不換行撐爆 | offender 是文字元素 | `overflow-wrap: anywhere` 或 `word-break: break-word` |
| 圖片/影片沒限寬 | offender 是 img/video | `img { max-width: 100%; height: auto; }` |
| 負 margin / 絕對定位元件超出 | offender 有 `position:absolute` 或負 margin | 收斂 margin,或父層 `overflow-x: hidden`(治標) |
| flex 子項不肯縮 | flex row 整列超寬 | 子項加 `min-width: 0`(flex item 預設 min-width:auto 會撐爆) |
| table 欄位總寬超過螢幕 | 是 `<table>` | 外層 `overflow-x:auto` 包起來捲動,或 `table-layout:fixed` + 收欄寬 |

## B. 元件重疊(overlap,兩個元件框相撞)

| 可能主因 | 修法 |
| --- | --- |
| 用了固定高度但內容在小螢幕變高 | 改 `min-height` 或拿掉固定 `height`,讓它撐開 |
| 絕對定位元件在小尺寸沒重新定位 | 加對應斷點的 `top/left` 調整,或小尺寸改回正常流 |
| 負 margin 在窄螢幕疊到隔壁 | 用斷點把負 margin 在小尺寸歸零 |
| flex/grid 沒給間距、子項被壓到重疊 | 加 `gap`,或讓容器在窄螢幕 `flex-direction: column` 改直向堆疊 |
| z-index 疊放但沒留空間 | 確認是否本來就該疊(下拉/浮層);若否,改成正常流排版 |

> 提醒:偵測排除了 absolute/fixed/sticky 的重疊(那通常是刻意的)。若報出來的是這類,多半是誤報,看截圖確認即可。

## C. 文字截斷(text-clipped,字被切掉 / 爆框)

| 可能主因 | 修法 |
| --- | --- |
| 容器固定寬 + `overflow:hidden` | 放寬容器,或允許換行 `white-space: normal` |
| `white-space: nowrap` 在小螢幕硬不換行 | 小尺寸斷點改 `white-space: normal` |
| 單行省略 `text-overflow:ellipsis` 但其實想全顯示 | 拿掉省略,或加 `title`/tooltip 讓使用者看得到全文 |
| 字級在小螢幕太大撐爆 | 用 `clamp()` 做流動字級,或斷點縮字 |
| flex 子項把文字壓扁 | 文字容器 `min-width: 0` + `flex-shrink` 調整 |

## D. 並排互擠 / 比例失衡(static 抓不到的視覺問題)

對應 SKILL.md Step 2.6 的 case。靜態偵測不會報,但實際很惱人。

| 情境 | 修法 |
| --- | --- |
| flex row 內「會變長的數字 + 固定寬 sparkline/icon」手機互擠 | 數字加 `text-sm sm:text-lg` 階梯字級 + 圖示加 `w-12 sm:w-24` 階梯寬度 |
| 寬表格(`min-w-[1380px]`)在手機關鍵欄佔比不對 | `<col class="w-[150px] md:w-[195px]" />` + 同步縮表 `min-w-[1335px] md:min-w-[1380px]` |
| 資料密集 row 字級在手機過大 | `text-[15px] md:text-[18px]`(用斷點 prefix,別覆寫桌機) |
| 徽章/燈號固定 px 在手機相對其他縮小過的文字顯得突兀 | `text-[12px] md:text-[14px]` + `min-w-[19px] md:min-w-[22px]` + `h-[19px] md:h-[22px]` 整組降一階 |
| 改了 A 的字級,相鄰 B 主從關係跑掉 | 同步調整 B(例 名稱 18→15 時,旁邊徽章 16→14) |

> 共同教訓:**永遠用斷點 prefix 加上去,不要直接覆寫桌機值**。改完手機**也要回桌機尺寸截圖對比**,確認沒被一起改掉。

## E. 觸控 / 行動裝置特性

對應 SKILL.md Step 2.7。

| 情境 | 修法 |
| --- | --- |
| 觸控目標 < 44×44px(WCAG 2.5.5) | `min-w-[44px] min-h-[44px]`,或 padding 撐 hit area / `::before` 擴展 |
| iOS Safari 點 input 自動 zoom | input/textarea/select `font-size: 16px` 以上(手機尺寸) |
| `100vh` 在行動瀏覽器跳動 / 底部被工具列吃 | 改 `100dvh` 或 `100svh`(Tailwind:`h-dvh` / `min-h-svh`) |
| iPhone 瀏海 / Home indicator 遮內容 | `padding: env(safe-area-inset-*)` + viewport meta 加 `viewport-fit=cover` |
| hover 才出現的功能手機叫不出來 | 改成點擊 toggle、永遠顯示,或用 `@media (hover: hover)` 包桌機 |
| 多層 sticky 堆疊吃光手機可視區 | 手機合併/收合層級;錨點目標加 `scroll-margin-top` |
| viewport meta 缺失或 `user-scalable=no` | `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">` |
| 手機橫躺破版 | `@media (orientation: landscape) and (max-height: 500px)` 特別處理 |

## F. Layout 結構陷阱

| 情境 | 修法 |
| --- | --- |
| flex 子項 `min-width: auto` 撐爆父層 / `truncate` 失效 | flex 子項加 `min-w-0` |
| 長英數 / URL / 代號撐爆容器 | `overflow-wrap: anywhere`(中英混排比 `break-all` 安全) |
| `<img>` 沒尺寸 → 載入時 reflow / CLS | `<img width="..." height="...">` 或 CSS `aspect-ratio` |
| grid `grid-template-columns` 寫死欄數,窄寬塌掉 | `repeat(auto-fit, minmax(<min>, 1fr))` 自動換行 |
| flex 沒 wrap、子項硬擠成一行 | 父層加 `flex-wrap: wrap` + `gap` |
| 只靠 margin 排間距,wrap 時垂直間距跑掉 | 改用 `gap`(flex/grid 都支援) |

## G. 浮層 / 互動細節

| 情境 | 修法 |
| --- | --- |
| modal 內容超出視窗、底部按鈕摸不到 | body `max-height: 80vh; overflow-y: auto` + footer sticky bottom |
| z-index 競態(toast 被 modal 遮等) | 訂 z-index token 系統(base/sticky/dropdown/modal/toast) |
| 鍵盤彈出遮住 input | input 聚焦時 `scrollIntoView({ block: 'center' })`;避免 fixed footer 卡在鍵盤下 |
| 錨點滾過去被 sticky header 遮一半 | 錨點目標 `scroll-margin-top: <header 高度>` |
| 動畫沒尊重 `prefers-reduced-motion` | 用 `@media (prefers-reduced-motion: reduce)` 關閉非必要動畫 |

## 通用原則

- **優先用斷點(media query)在「小尺寸」覆蓋**,別動桌機已 OK 的樣式。
- **改的是樣式/token,不是邏輯**。固定寬度若來自資料/設定,先確認是不是邏輯層的東西。
- **一次修一類、一個尺寸**,改完重跑偵測 + 看截圖確認沒回歸。
- 治標(`overflow-x:hidden` 把溢出藏起來)只在找不到元兇、且趕時間時用,並標記為待追。
