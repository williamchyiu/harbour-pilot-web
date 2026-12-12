# 離線資產工具

這些腳本不是遊戲執行時的一部分；只有在你要重新產生 GLB 船模、縮圖或重新下載 Polyfork 素材時才需要。

## 需求

- **Blender 5.2**（船模轉換與縮圖）
- Python 3.10+
- 原始 FBX 與 `.fbm` 貼圖資料夾（預設 `C:\Users\user\Downloads\AI Morris lesson\ship`）

## 1. 重新轉換 12 艘 FBX → GLB

```bat
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b -noaudio -P tools\convert_boats.py
```

- 會讀取 `vessel_*.fbx` 與對應的 `vessel_*.fbm/` 貼圖。
- 輸出到 `assets/models/boats/*.glb`，並更新 `assets/models/boats/boats.json`。
- 每艘船：**米制長度**、**船頭朝向 +Z（glTF）**、龍骨貼 0、1024 px base/normal/ORM 貼圖。
- 原始 FBX 不會被修改；只讀取。
- 如果 FBX 不在預設路徑：

```bat
set BOAT_FBX_DIR=D:\path\to\fbx
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b -noaudio -P tools\convert_boats.py
```

> 重新執行會覆蓋 `assets/models/boats/` 內的 GLB；如果只是想玩，不需要執行這個腳本。

## 2. 重新渲染船塢縮圖

```bat
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b -noaudio -P tools\render_boat_thumbnails.py
```

輸出到 `assets/thumbnails/boats/`（720×460 PNG）。使用 EEVEE、三點燈與反射地板；船的船頭朝畫面左前。

## 3. 重新下載 Polyfork 場景素材

```bat
python tools\download_polyfork_assets.py
```

- 從 <https://polyfork.dev> 下載本作使用的 80 個 GLB 到 `assets/models/polyfork/`。
- 已存在的檔案會跳過；要重新下載請先刪除該檔。
- Polyfork 授權：可商業使用、無需署名，但**不得單獨再散布素材檔**。詳見 `THIRD_PARTY_NOTICES.md` 與 <https://polyfork.dev/licensing>。

## 4. 快速檢查

本機伺服器啟動後，可以用瀏覽器開：

```
http://127.0.0.1:8138/?mode=free&time=sunset&debug=1
```

`?debug=1` 會顯示 FPS、座標、航速與 draw call。若要看特定船：

```
http://127.0.0.1:8138/?mode=harbor&vessel=policeLaunch
```
