# 港灣領航 · UI / 教學 / Loading

玩家可見標題只有「港灣領航」。以下表格對應選單、教學、Loading、小地圖魚市場與資產顯示名。物理、天氣、OpenData 不在這份範圍。

## UI 文案表

| 位置 | 元件 | 文案 |
| --- | --- | --- |
| 瀏覽器分頁 | `<title>` | 港灣領航 |
| 瀏覽器說明 | meta description | 港灣領航。在維多利亞港選船出航：領航、比賽、商業捕魚與自由巡航。 |
| Loading | 眉題 | 維多利亞港 |
| Loading | 標題 | 港灣領航 |
| Loading | 玩法提示 | 見下方提示輪播 |
| Loading | 進度 | `0%`–`100%`，狀態句隨載入更換 |
| Loading | 版權細字 | © 2026 港灣領航 |
| 主選單 | 標誌 | 港 |
| 主選單 | 品牌 | 港灣領航 |
| 主選單 | 品牌副標 | 維多利亞港 |
| 主選單 | 主標 | 港灣 / 領航 |
| 主選單 | 主標副標 | 維多利亞港 |
| 主選單 | 導語 | 一條維港航道。從貨櫃碼頭到天星小輪，選一艘船，然後出航。 |
| 主選單 | 提示 | 按 1 2 3 4 直接出航 · 拖動下方船塢選船 · 教學航程會先確認選船 |
| 主選單 | 航程 00 | 教學航程 · 選船 · 航行 · 捕魚 · 魚市場 · 賣魚 |
| 主選單 | 教學已點一次 | 再按一次，開始教學 |
| 主選單 | 頁腳 | 維多利亞港 · 本機單人 |
| 操作說明 | 首段 | 在維多利亞港選一艘船出航。領航、比賽、商業捕魚、教學與自由巡航共用同一片海。 |
| 操作說明 | 教學句 | 教學航程：先選船，再航行、捕魚、按小地圖前往魚市場，減速賣魚。 |
| 操作說明 | 版權 | © 2026 港灣領航 |
| 教學 HUD | 眉題 | 港灣領航 · 教學 |
| 教學 HUD | 目標 | 教學 · {步驟名} |
| 小地圖 | 說明 | 魚市場 · {市場短名} · {距離} m |
| 捕魚面板 | 市場 | 魚市場 {短名} · {距離} m |
| 教學完成 | 標題 | 教學完成 |
| 教學完成 | 內文 | 你已經選船、航行、捕魚、抵達魚市場，並賣出漁獲。 |
| 啟動視窗 | 標題 / 提示 | 港灣領航 |

### Loading 玩法提示輪播

1. 在船塢選一艘船，再選擇航程。
2. W 前進、S 後退，A 與 D 轉向。
3. 按 F 放下拖網，速度保持在 14 節以下穿越魚群。
4. 小地圖會標出魚市場圖示、距離，以及指向市場的箭頭。
5. 進入魚市場範圍後，減速到 5 節以下即可賣魚。
6. 筲箕灣收購全部漁獲；香港仔只收稀有與傳奇；大澳可換船塢升級。

每 4.2 秒換一則，載入進度每跨 20% 也換一則。

## 教學步驟表

| 步 | id | 標題 | 玩家要做的事 | 完成條件 | 畫面上的提示 |
| --- | --- | --- | --- | --- | --- |
| 1 | select | 選船 | 在船塢點一艘船，再按一次「教學航程」 | 第二次按下教學航程，並帶著目前選中的船出發 | 船塢高亮。卡片寫「再按一次，開始教學」 |
| 2 | sail | 航行 | W 前進、S 後退，A 與 D 轉向 | 累計航程達到 45 m | 教練卡顯示 `已航行 n / 45 m` |
| 3 | fish | 捕魚 | 按 F 放下拖網，14 節以下穿越魚群 | 貨艙至少 1 尾 | 按 F 放下拖網，低速穿越魚群 |
| 4 | market | 前往魚市場 | 看小地圖圖示、距離、箭頭與高亮 | 進入最近魚市場範圍 | 教練卡帶目前市場名與距離 |
| 5 | sell | 賣魚 | 在範圍內把速度降到 5 節以下 | 交易完成（既有賣魚規則） | 魚市場內減速到 5 節以下賣魚 |
| — | done | 教學完成 | 關掉收據後出現完成對話 | 賣魚視窗關閉 | 可繼續這趟航程，或回主選單 |

商業捕魚模式仍使用拖網漁船。教學航程使用玩家在船塢選的那艘船。賣魚價格、速度上限與靠泊沒有改。

## Loading 資產清單

全部畫在頁面裡，不另請求圖片，避免載入前閃一下空圖。

| 資產 | 位置 | 作用 |
| --- | --- | --- |
| 維港剪影 | `index.html` `.boot__harbour` | 天際線剪影 |
| 船剪影 | `index.html` `.boot__ship` | 船體剪影，左右緩移 |
| 水線 | `.boot__waterline` | 剪影下的海面線 |
| 進度條 | `#bootBar` | 寬度等於載入比例 |
| 進度光帶 | `.boot__bar i::after` | 條上持續掃過，表示還在載入 |
| 百分比 | `#bootPct` | `0%`–`100%` |
| 玩法提示 | `#bootTip` | 上表 6 則輪播 |
| 狀態句 | `#bootStatus` | 船塢 / 岸線的顯示名，不出現檔名 |
| 版權細字 | `.boot__legal` | © 2026 港灣領航 |
| 預繪底色 | `WebGLRenderer.setClearColor(#040c14)` | 與頁面底色相同 |
| 預編譯 + 兩幀 | `boot()` 在揭開 Loading 之前 | 先畫出選單海面，再淡出 Loading |

## 資產名映射表

載入時玩家看到「船塢 · 顯示名」或「維港岸線 · 顯示名」。對不上的 id 顯示「維港景物」，不顯示檔名。

### 船

| 內部 id | 顯示名 |
| --- | --- |
| sunreef | Sunreef 70 雙體遊艇 |
| hovercraft | AP-188 氣墊船 |
| dukling | 鴨靈號中式帆船 |
| fireboat20 | 滅火輪 20 |
| policePatrol | 水警巡邏艇 |
| policeLaunch | 水警輪 54 |
| trawler | 拖網漁船 |
| starFerry | 天星小輪 |
| fastFerry | 雙體高速客輪 |
| turbojet | TurboJET 噴射船 |
| tripleDeck | 三層渡輪 |
| fireboat06 | 滅火輪 06 |

### 岸線與城市

| 內部 id | 顯示名 |
| --- | --- |
| boardwalk-deck-run-c1f678 | 海濱木板道 |
| boardwalk-railing-run-4851f1 | 海濱欄杆 |
| promenade-paving-tile-5656ce | 海濱地磚 |
| promenade-shelter-788f46 | 海濱候車亭 |
| seafront-lamp-post-28bada | 海濱路燈 |
| back-to-back-promenade-8c153b | 雙向海濱步道 |
| pier-head-platform-63662b | 碼頭平台 |
| sea-wall-run-91e459 | 海堤 |
| rock-armour-revetment-aea1ca | 拋石護岸 |
| mooring-bollard-2d4bc9 | 繫纜樁 |
| lifebuoy-on-a-post-57421b | 救生圈 |
| boat-shed-74c94f | 船屋 |
| beach-cafe-kiosk-9e8f6d | 海濱小食亭 |
| promenade-bandstand-1a71b5 | 海濱樂台 |
| seafront-wayfinding-post-67fc84 | 海濱指示牌 |
| tide-post-11a866 | 潮位樁 |
| net-pile-0bd489 | 漁網堆 |
| lobster-pot-stack-d870f0 | 蝦籠堆 |
| fisherman-in-waders-6dc25e | 漁人 |
| slipway-ramp-1e595f | 滑道 |
| rowing-dinghy-022673 | 小艇 |
| office-tower-8d148a | 辦公大樓 |
| cast-iron-loft-d05908 | 鐵骨廠房 |
| brick-tenement-5257e9 | 磚砌唐樓 |
| brownstone-row-house-e58392 | 排屋 |
| corner-shop-db18e2 | 街角商店 |
| street-lamp-136745 | 街燈 |
| park-bench-dc8b62 | 長椅 |
| globe-lamp-346cb6 | 球形路燈 |
| bus-shelter-f786b4 | 巴士站 |
| street-tree-0d33f3 | 行道樹 |
| plaza-tile-23b48e | 廣場地磚 |
| sidewalk-tile-4dfa7b | 行人路地磚 |
| yellow-cab-8df4a0 | 的士 |
| city-bus-49fd97 | 巴士 |
| delivery-truck-a9537e | 貨車 |
| hot-dog-cart-115192 | 小食車 |
| newsstand-6dfd65 | 報攤 |
| traffic-light-b217a2 | 交通燈 |
| fire-hydrant-b68b17 | 消防栓 |
| rooftop-water-tower-b38362 | 天台水箱 |
| movie-theater-8c710a | 戲院 |
| dock-cargo-crane-ccd97f | 碼頭吊機 |
| yard-crane-316e4a | 貨場吊機 |
| dock-warehouse-bf0967 | 碼頭倉庫 |
| brick-depot-warehouse-3dd642 | 磚倉 |
| modular-freight-container-412fd5 | 貨櫃 |
| cargo-container-fd73bc | 貨櫃箱 |
| dock-cargo-barge-69dc4b | 貨駁 |
| cargo-freighter-d89fdc | 貨輪 |
| old-lighthouse-48ca6c | 燈塔 |
| nav-beacon-1211c9 | 航標 |
| dive-marker-buoy-21beb7 | 浮標 |
| loading-gantry-34460f | 裝卸架 |
| cargo-loader-a3da44 | 裝卸車 |
| flatbed-delivery-lorry-571458 | 平板貨車 |
| container-snack-kiosk-7036e5 | 貨櫃小食亭 |
| market-stall-94937d | 市場攤檔 |
| mercado-stall-6e6ba3 | 魚市場攤檔 |
| wooden-crate-e46521 | 木箱 |
| barrel-8d63c4 | 木桶 |
| freight-crate-and-sack-f49cbb | 貨箱與麻包 |
| drying-net-rack-93ec3b | 曬網架 |
| tower-crane-mast-1784a3 | 塔吊主桅 |
| tower-crane-top-d8d9c9 | 塔吊頂部 |
| mobile-crane-671d3f | 流動吊機 |
| site-cabin-e9ee10 | 地盤櫃 |
| steel-frame-bay-91d3b6 | 鋼架 |
| site-lighting-tower-674c45 | 地盤燈塔 |
| concrete-core-section-39af7c | 混凝土核心 |
| scaffold-bay-4e051b | 棚架 |
| broadleaf-oak-997c22 | 橡樹 |
| tall-pine-tree-ab4108 | 松樹 |
| round-bush-cd2ac0 | 圓灌木 |
| large-boulder-a29b99 | 大石 |
| medium-rock-e08405 | 石塊 |
| grass-tuft-a40a08 | 草叢 |
| fern-plant-1559b8 | 蕨 |
| maple-tree-65fa12 | 楓樹 |
| birch-tree-181b33 | 樺樹 |

## 小地圖魚市場

商業捕魚與教學航程的小地圖會：

- 用攤檔加魚形圖示標出三個魚市場
- 高亮最近的一個，並畫呼吸光環
- 在圖示旁寫市場短名與公尺距離
- 目標超出雷達範圍時，在圓邊畫箭頭，箭頭內側寫距離
- 雷達說明改為「魚市場 · 短名 · 距離 m」

領航與比賽的小地圖不搶它們自己的航點。

## 驗收 checklist

- [ ] 分頁標題、Loading、主選單標誌與說明視窗只出現「港灣領航」，沒有「III」「第三版」
- [ ] 玩家可見文字沒有「港灣領航3」「12FBX船模」「Polyfork 3D場景」，也沒有 FBX、Polyfork
- [ ] Loading 有維港剪影、船剪影、會動的進度條、百分比、輪播提示、底部版權細字
- [ ] Loading 淡出前已經畫過選單海面，底色是 `#040c14`，不會先閃全黑
- [ ] 載入狀態句是「船塢 · 船名」或「維港岸線 · 景物名」，不是檔名
- [ ] 80 個岸線 id 都有顯示名（與 `src/display-names.js` 一致）
- [ ] 主選單有「教學航程」；第一次點只高亮船塢並請玩家選船
- [ ] 第二次點「教學航程」用目前選中的船出發，不強制改成拖網漁船
- [ ] 教學順序是選船 → 航行 45 m → 捕到魚 → 進入魚市場 → 5 節以下賣出
- [ ] 捕魚與教學的小地圖有魚市場圖示、距離、範圍外箭頭、最近市場高亮
- [ ] 賣完後先出現交易收據，關掉後出現「教學完成」
- [ ] 商業捕魚仍強制拖網漁船；比賽、領航、自由巡航的操作沒有被改掉
- [ ] 船的浮力、碰撞、天氣時段與 OpenData 沒有因這次 UI 改動而變
