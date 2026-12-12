# 港灣領航 · Harbour Pilot (Web)

把維多利亞港搬進瀏覽器的單人 3D 海事遊戲。內建 **12 艘真實 3D 船模** 駕駛，場景與港灣道具來自 **Polyfork**，其餘燈光、水面、天際線與玩法由 three.js 即時生成。

> 這是獨立的網頁版專案；Roblox 原版位於 [Roblox-Harbor-Simulator](https://github.com/williamchyiu/Roblox-Harbor-Simulator)。

![主選單](docs/screenshots/menu.jpg)

## 快速開始

### Windows：雙擊 `開始遊戲.bat`
### Linux / macOS：執行 `./開始遊戲.sh`

1. 需要 **Python 3.10 或以上**（Windows 安裝時勾選 *Add Python to PATH*）。
2. Windows 雙擊 `開始遊戲.bat`，Linux / macOS 在終端機執行 `./開始遊戲.sh`。
3. 它會啟動一個只綁定 `127.0.0.1` 的本機伺服器，並自動開啟瀏覽器。
4. 遊玩期間請保持該視窗開著；按 `Ctrl+C` 或關閉視窗即可停止。

也可以手動啟動：

```bash
python3 server.py
```

終端機會印出網址（預設 `http://127.0.0.1:8138/`；如果 port 被佔用會自動往後找）。

> **為甚麼不能直接雙擊 `index.html`？**
> 這個版本用 ES Modules 載入 `.js`，用 `fetch` 載入 `.glb` 船模與場景。瀏覽器基於安全理由會封鎖 `file://` 的這些請求，所以需要一個本機 HTTP 伺服器。伺服器沒有後端、沒有登入、不會對外開放。

建議使用 **桌面版 Chrome / Edge**（需要 WebGL 2）。版面與觸控操作也支援窄視窗與觸控設備，但 `server.py` 只綁定本機 `127.0.0.1`，不對外開放區網。

## 操作

| 按鍵 | 功能 |
|---|---|
| `W` / `S`、`↑` / `↓` | 前進 / 後退 |
| `A` / `D`、`←` / `→` | 左轉 / 右轉 |
| `E` | 使用 Harbour GP 道具（加速 / 濃霧） |
| `F` | 放下 / 收起拖網（商業捕魚） |
| `H` | 汽笛 |
| `C` | 追蹤 / 高處 / 電影環繞視角 |
| `T` | 日間 / 黃昏 / 夜景 |
| `M` | 靜音 |
| `Esc` | 暫停 / 返回 |
| 主選單 `1`–`4` | 直接進入 VTS / Harbour GP / 商業捕魚 / 自由巡航 |

- 主選單下方是**船塢**：點選任一船卡即換船；再按上方航程出航。
- 手機／觸控：左下方虛擬搖桿控制油門與轉向，右方按鈕對應拖網、道具與汽笛；右上角可暫停。
- 音效由 WebAudio 即時合成；第一次點擊畫面後才會啟動（瀏覽器限制）。

## 四個航程

### 01 · VTS 領航

由 PIER A 出發，沿航道前往 PIER B 的綠色泊位，泊位內降到 2 節以下並對準碼頭軸線，保持位置完成靠泊。完成後會依用時、超速、碰撞、靠泊速度與對準角度給 **S / A / B / C** 評級與金幣，並可接下一個泊位（B ↔ A）。

![VTS 領航](docs/screenshots/harbor.jpg)

### 02 · Harbour GP

6 艘船、8 個閘門、3 圈。玩家從船塢選擇 GP 合資格船隻（氣墊船、Sunreef 70、鴨靈號、滅火輪 20、水警巡邏艇、水警輪 54），其餘 5 艘為 AI 對手。問號箱提供「加速」或「濃霧」；`E` 使用。HUD 顯示名次、圈數、下一個閘門、全體進度與領先距離。完賽有完整名次表與金幣獎勵。

![Harbour GP](docs/screenshots/race.jpg)

### 03 · 商業捕魚

駕駛拖網漁船，按 `F` 放下拖網，以 1.2–14 節穿越魚群。漁獲自動入艙，顯示普通 / 稀有 / 傳奇。三個魚市場：

- **筲箕灣**：全部魚種，標準價。
- **香港仔**：只收稀有與傳奇，+35%；普通魚退回。
- **大澳**：以整艙漁獲換取 **二級貨艙（250 kg）**，再換 **深海聲納**，之後以 0.8 倍收購。

靠近市場並降到 5 節以下會自動交易，收據會列出成交、退回與升級。

![商業捕魚](docs/screenshots/fishing-net.jpg)

### 04 · 自由巡航

沒有任務、沒有時限。選一艘船，在維港慢慢開；`C` 切換視角、`T` 切換燈光。適合看船、看夜景、測試轉向。

![夜景](docs/screenshots/night.jpg)

## 船塢：12 艘真實 FBX 船模

船模由你提供的 FBX 轉換而成，長度以米為單位正規化，船頭統一朝向 +Z，浮力線與吃水按船型設定：

| 船 | 長度 | 類型 | Harbour GP |
|---|---:|---|---|
| Sunreef 70 雙體遊艇 | 21.3 m | Power catamaran | ✓ |
| AP-188 氣墊船 | 18.0 m | Hovercraft | ✓ |
| 鴨靈號中式帆船 | 20.0 m | Heritage junk | ✓ |
| 滅火輪 20 | 24.0 m | Fire services | ✓ |
| 水警巡邏艇 | 18.0 m | Marine police | ✓ |
| 水警輪 54 | 28.0 m | Marine police | ✓ |
| 拖網漁船 | 21.0 m | Commercial fishing | — |
| 天星小輪 | 34.0 m | Iconic ferry | — |
| 雙體高速客輪 | 35.0 m | High-speed ferry | — |
| TurboJET | 35.0 m | Turbojet ferry | — |
| 三層渡輪 | 42.0 m | Harbour ferry | — |
| 滅火輪 06 | 20.0 m | Fire services | — |

另外 4 艘（天星小輪、TurboJET、水警輪 54、滅火輪 06 等）會作為 AI 交通船在維港行駛；所有船都有導航燈、尾流、船首水花與日夜狀態。

## 畫面與技術

- **three.js r186**（本機 `vendor/`，MIT）＋ EffectComposer / UnrealBloom / OutputPass。
- **即時平面反射水面**：Reflector 基礎上的自訂 shader，加入波浪法線、菲涅爾、日落／月夜反光、霧與岸邊泡沫。
- **自訂天空 shader**：日夜漸變、雲層、太陽／月亮、星星（星星只在主相機，不反射進水面）。
- **自訂維港天際線**：IFC、BOC、中環廣場、The Center、ICC、鐘樓、文化中心、會展、天星碼頭、摩天輪、貨櫃碼頭龍門吊與貨櫃場；窗戶使用程序化 facade texture，夜間由 emissive 與 bloom 點亮。
- **Polyfork 80 個 GLB 場景資產**：海岸木板道、欄杆、路燈、長椅、市場攤位、貨櫃、吊機、倉庫、樹木、岩石、船隻與街景；重複物件以 InstancedMesh 減少 draw call。
- **12 艘 FBX 船模**以 Blender 5.2 離線轉成 GLB：1024 px base color / normal / ORM，統一米制、船頭 +Z、龍骨貼水面。
- 尾流 ribbon、船首噴霧粒子、導航燈、探照燈、汽笛與引擎聲（全部 WebAudio 合成）。
- 日 / 黃昏 / 夜景三組燈光與曝光；PMREM 環境反射；晝夜城市窗燈與海岸燈。
- HUD：速度錶、節流閥、羅盤、雷達（岸線、船、魚群、市場、閘門）、模式面板、無線電、提示與結果收據。
- 響應式版面與觸控搖桿；手機版隱藏大型雷達／速度錶，改用精簡速度條。

### 效能 / 畫質

預設桌面 `high`、窄螢幕 `medium`。也可以在網址加上：

```
?quality=medium
?quality=low
```

`low` 會降低 render pixel ratio、關閉陰影、降低水面反射解析度。若幀數不足，先試 `medium`。水面反射與 bloom 是主要成本。

### 快速測試網址

```
http://127.0.0.1:8138/?mode=harbor&vessel=policeLaunch&time=sunset
http://127.0.0.1:8138/?mode=race&vessel=hovercraft
http://127.0.0.1:8138/?mode=fishing&time=night
http://127.0.0.1:8138/?mode=free&vessel=starFerry&time=day
```

`?debug=1` 會顯示 FPS、座標、航速與 draw call 偵錯面板。

## 檔案結構

```text
index.html                 主選單、HUD、模態框骨架、import map
styles.css                 版面、HUD、手機版、動效
server.py                  本機靜態伺服器（ThreadingHTTPServer）
開始遊戲.bat               雙擊啟動伺服器＋瀏覽器
src/main.js                啟動、遊戲迴圈、相機、選船、時間
src/config.js              船、世界、賽道、魚、市場、燈光、數值
src/rules.js               純規則：限速、靠泊評級、售價、漁獲、賽道
src/assets.js              GLB 載入、重試、InstancedMesh 工具
src/world.js               3D 維港：岸線、碼頭、貨櫃碼頭、市場、燈塔、山
src/city.js                自訂天際線與地標、程序化窗戶
src/sky.js                 天空、雲、太陽／月亮、星星、燈光
src/water.js               平面反射水面、岸邊泡沫
src/boats.js               FBX→GLB 船、物理、導航燈、尾流
src/wake.js                尾流 ribbon 與船首噴霧
src/textures.js            混凝土、木材、帆布、燈光等程序化材質
src/hud.js                 HUD、雷達、模態框、收據
src/input.js               鍵盤、虛擬搖桿、觸控
src/audio.js               WebAudio 引擎、汽笛、提示音
src/modes/                 harbor / race / fishing / free
tests/                     純規則測試頁（PASS 10）
assets/models/boats/       12 艘轉換後的 GLB（+ boats.json 來源資料）
assets/models/polyfork/    80 個 Polyfork GLB 與 manifest
assets/thumbnails/boats/   12 張船塢縮圖（Blender EEVEE 渲染）
vendor/                    three.js r186 與 addons（MIT）
tools/                     FBX→GLB、批次下載、縮圖渲染的離線腳本
docs/screenshots/          README 用的實機截圖
```

## 測試

純規則測試（不需要 WebGL）：

```
http://127.0.0.1:8138/tests/
```

應顯示 **PASS 10 / FAIL 0**，覆蓋限速、港區範圍、靠泊評級、三個魚市場報價、大澳升級順序、賽道閘門與漁獲。3D 渲染、船模載入、模式流程與觸控則以實機瀏覽器驗收。

## 素材與授權

- **Three.js**：MIT，授權檔在 `vendor/THREE-LICENSE.txt`。
- **Polyfork 素材**：每個資產的授權為「可用於商業專案、無需署名；不得單獨轉售／再散布檔案本身」。本作把它們作為遊戲場景的一部分保存在本機 `assets/models/polyfork/`；如果你要把整個遊戲公開發布，請先閱讀 <https://polyfork.dev/licensing> 並遵守其條款。素材頁面：<https://polyfork.dev/assets>。
- **12 艘 FBX 船模**：由使用者提供的原始 FBX 轉換而來；原始檔案與版權屬原提供者。本專案沒有修改原始 FBX。
- 其餘幾何、材質、UI、音效皆由程式即時生成；沒有使用第三方圖片或音檔。字體使用 Windows 內建中文字體，沒有打包字體檔。
- 詳細清單與注意事項見 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。

## 疑難排解

**看到「無法啟動 3D 海圖」或一直停在載入畫面**
- 請用 `開始遊戲.bat` 或 `python server.py` 啟動，不要直接開 `index.html`。
- 確認瀏覽器支援 WebGL 2；用 Chrome / Edge 最新版。
- 終端機／黑色視窗是否仍在執行？關掉它伺服器就停了。

**Port 被佔用**
`server.py` 會從 8138 往後找空 port，並把實際網址印在視窗。以視窗顯示的為準。

**很卡**
- 換 `?quality=medium` 或 `?quality=low`。
- 關掉其他 WebGL / 影片分頁。
- 水面反射、bloom 與高 DPI 是主要 GPU 成本。

**沒有聲音**
瀏覽器要等第一次點擊才允許 AudioContext；點一下畫面或按鈕即可。`M` 可靜音。

**更新後看到舊畫面**
`Ctrl + Shift + R` 強制重新整理。`.glb` 與圖片會快取一小時，程式碼與 HTML 不快取。

**想清除金幣 / 升級 / 最佳時間**
在瀏覽器主控台執行：

```js
Object.keys(localStorage)
  .filter(k => k.startsWith("harbour-pilot-3-"))
  .forEach(k => localStorage.removeItem(k));
```

## 範圍與已知限制

- 單人遊戲；沒有後端、多人同場、排行榜或雲端存檔。
- 金幣、升級與最佳賽事時間存在瀏覽器 `localStorage`。
- 船模是使用者提供的低多邊形 FBX 轉換版，並非 Roblox 的原始船殼或高模。
- Polyfork 場景是刻意保留低多邊形風格的港灣；它不是一比一的維港測繪，地標位置與高度為視覺構圖調整過。
- AI 船隻走固定航線，不具備完整避碰 AI；比賽 AI 走賽道與車道偏移，但不做船與船的剛體碰撞。
- 沒有完整 GDD 的所有功能（例如 VTS 塔台派遣、五種道具、排行榜）。
- 手機版以可玩性優先：隱藏大型雷達，只保留精簡速度條與模式面板。

## 開發備註

`tools/` 內有可重現資產的腳本：

- `convert_boats.py`：Blender 5.2 headless，把原始 FBX 正規化為 GLB（米制、船頭 +Z、1024 貼圖、ORM 合併）。
- `download_polyfork_assets.py`：從 Polyfork 下載本作使用的 80 個 GLB。
- `render_boat_thumbnails.py`：用 Blender EEVEE 渲染船塢縮圖。

原始 FBX 路徑預設為 `C:\Users\user\Downloads\AI Morris lesson\ship\vessel_*.fbx`；如搬移了資料夾，請先修改腳本內的 `SRC`。詳細用法見 `tools/README.md`。

## 致謝

- 船模：使用者提供的 12 艘 FBX。
- 場景素材：[Polyfork](https://polyfork.dev)（低多邊形 3D 素材庫）。
- 引擎與後製：[three.js](https://threejs.org) r186（MIT）。
- 構想：原 `ship` 專案的維多利亞港海事玩法，以及舊 `web 版港灣領航` 的三模式框架。

---

*港灣領航 · Harbour Pilot (Web) · 22°17′N · 114°10′E · 2026*
