# 第三方素材與授權

本資料夾是 `D:\港灣領航3` 的獨立作品（由 `D:\港灣領航2` 複製後修改），與原始 Roblox 專案 `ship` 及舊的 `web 版港灣領航` 分開。以下列出使用到的第三方資源。

## Three.js

- 版本：r186（`vendor/three.module.js`、`vendor/three.core.js`，以及 `vendor/addons/` 內的 GLTFLoader、EffectComposer、UnrealBloomPass、OutputPass、Reflector 等）
- 授權：MIT License
- 授權全文：`vendor/THREE-LICENSE.txt`
- 網站：https://threejs.org

## Polyfork 3D 資產

- 來源：https://polyfork.dev/assets
- 使用數量：80 個 GLB，位於 `assets/models/polyfork/`，包含海岸木板道、欄杆、路燈、長椅、市場攤位、貨櫃、吊機、倉庫、樹木、岩石、船隻、街景等。
- Polyfork 資產頁列出的授權為：
  > Use in commercial projects, no attribution. No redistribution of the files themselves.
  > https://polyfork.dev/licensing
- 意思是：可商業使用、不需署名；但**不得把素材檔案本身當作素材包單獨轉售或再散布**。本專案把它們作為遊戲場景的組成部分保存在本機。若你要把整個遊戲公開散布，請先閱讀 Polyfork 的授權頁，確認你的散布方式符合條款；必要時把 `assets/models/polyfork/` 換成你自己擁有授權的素材。
- 原始下載清單與腳本：`tools/download_polyfork_assets.py`、`assets/models/polyfork/manifest.json`。

## 12 艘 FBX 船模

- 來源：使用者提供的 FBX，原始路徑為 `C:\Users\user\Downloads\AI Morris lesson\ship\vessel_*.fbx`。
- 本作使用 Blender 5.2 離線轉換成 `assets/models/boats/*.glb`；**沒有修改原始 FBX 檔**。
- 船模的版權與使用許可屬於原始提供者；本資料夾不另行授予這些船模的再散布權。
- 轉換腳本：`tools/convert_boats.py`。
- 船塢縮圖由本作以 Blender EEVEE 從轉換後的 GLB 渲染（`assets/thumbnails/boats/`），不是 Polyfork 的縮圖。

## 字體

- 使用 Windows 系統內建字體（Microsoft JhengHei、PMingLiU / Songti TC、Bahnschrift、Consolas 等）。
- 專案沒有打包或散布字體檔。

## 音效與圖片

- 遊戲內引擎聲、汽笛、提示音、水聲皆由 `src/audio.js` 以 WebAudio 即時合成。
- UI、天空、水面、城市窗戶、尾流、泡沫、船塢以外的世界材質皆由程式生成。
- 沒有使用第三方音檔或圖片（README 內的截圖是本作實機截圖）。

## 原始專案

- 原始 Roblox 專案：`C:\Users\user\Downloads\AI Morris lesson\ship`；本作只有讀取 FBX 與參考玩法，沒有寫入或修改該專案。
- 舊的瀏覽器版：`C:\Users\user\Downloads\AI Morris lesson\web 版港灣領航`；本作複製了它的 three.js vendor 檔案作起點，但沒有修改該資料夾。
