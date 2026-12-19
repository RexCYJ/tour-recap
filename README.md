# Tour Recap

Windows 桌面端 **3D / 2D 旅遊足跡視覺化與 1080p–4K 高畫質影片製作工具**。匯入旅遊相片後，自動解析拍攝時間與 GPS 座標，在 3D 地球或 2D 平面地圖上動態重現移動軌跡、交通載具與相片卡片，並支援四種離線視覺風格與無掉幀離屏影片匯出。

---

## 核心功能

### 相片匯入與智慧整理
- **批次匯入**：支援拖放整個資料夾或多選匯入 JPG、PNG、WebP 與 iPhone **HEIC** 格式。
- **Main Process 離線解析**：於 Electron Main Process 使用 `exifr`、`heic-decode` 與 `sharp` 解析 EXIF（`DateTimeOriginal`、GPS 經緯度）、完成 HEIC 轉檔並生成縮圖，避免渲染端卡頓。
- **地點智慧群聚 (Clustering)**：自動合併時間相鄰且距離小於預設閾值（200 公尺）的相片為單一節點；可展開調整相片順序、隱藏相片或拆分節點。
- **例外處理與編輯**：
  - 無 GPS 相片自動歸類至側欄「待定位」區塊，可於地圖點選座標或輸入地名搜尋補齊。
  - 無拍攝時間相片退回檔案修改時間並加上警示標記，供手動更正。
  - 支援節點時間/地名/座標微調、地圖拖曳圖釘、純途經點新增/刪除及批次編輯。

### 確定性時間軸與智慧鏡頭引擎
- **純函式狀態機**：透過 `evaluateTimelineState(project, timeSec, viewport)` 同步驅動即時預覽、進度條拖曳（Scrubbing）與 4K 逐幀輸出，鏡頭一律使用 `map.jumpTo(...)`，確保預覽與匯出 100% 一致。
- **球面大圓路徑 (Slerp)**：採用 3D 單位球面線性內插計算軌跡與載具朝向角，天然避免跨 180° 換日線反向繞地球。
- **防暈眩自適應縮放 (Anti-Bounce Smart Zoom)**：依安全框與起終點距離動態計算巡航縮放曲線，同市區短距離移動不強行拉遠彈跳。
- **交通載具與速度控制**：支援 7 種交通方式（飛機、火車/高鐵、汽車、巴士、步行、船隻、無圖示），可獨立調整分段秒數與全域速度倍率。
- **結尾全景總覽 (`OVERVIEW`)**：行程播畢後自動拉遠鏡頭納入標記與路線；當 3D 地球模式跨距過大或直式窄畫面（`height > width`）無法完整容納時，自動聚焦標記較密集的主要區域，同時總覽標題仍以完整行程整理。預覽與 4K 匯出採用同長寬比的固定面積參考視窗，確保聚焦決策完全一致。

### 四大離線視覺主題
所有開源字體（`.woff2`）、SVG 裝飾與紙張紋理貼圖皆打包於本機 `src/assets/themes/`，不依賴線上 CDN，確保繁體中文顯示一致：

| 主題 ID | 風格名稱 | 視覺特色 |
| :--- | :--- | :--- |
| `tech` | 科技 | 深空霓虹藍、45° 切角 HUD、青色準星卡片、等寬時間與座標 |
| `diary` | 日記 | 暖紙色調、拍立得白邊卡片、依節點 ID 雜湊固定的傾角與和紙膠帶 |
| `retro` | 復古 | 仿古羊皮紙、封蠟紅軌跡、郵戳日期章、紙紋顆粒與深棕暗角 |
| `rococo` | 洛可可 | 象牙白與香檳金、雙層金框、四角卷草雕花與柔和光影 |

### 多比例安全框與等比例縮放
- 支援 5 種畫布比例：`16:9`、`9:16`、`4:3`、`3:4`、`1:1`（橫式/直式切換）。
- 相片卡片、底部資訊文字與 HUD 皆依安全框尺寸等比例縮放，視窗調整與高解析度匯出比例一致。

### 高畫質影片匯出（1080p–4K）
- 內建 `ffmpeg-static`，採用 **Electron 離屏視窗逐幀擷取 + 原始 BGRA 串流直寫 FFmpeg `stdin`**，零暫存圖檔、不受螢幕解析度限制且無掉幀。
- 支援 **30 / 60 FPS** 與三段品質預設（`compact` / `balanced` / `high`）。
- 自動偵測硬體編碼器（`h264_nvenc` / `h264_qsv` / `h264_amf`），若失敗會自動退回軟體編碼 `libx264`。

### `.tourrecap` 專案檔與免費圖資
- 專案儲存為輕量 JSON 檔（`.tourrecap`），僅紀錄原圖本機路徑參照，不內嵌原圖；開啟時若偵測到檔案移動或遺失，提供批次重新連結流程。
- 底圖預設採用免 API Key 的 OpenFreeMap 開源向量圖磚（可於設定中自訂圖磚來源）。
- 反向地理編碼採用 OpenStreetMap Nominatim API，內建**本機持久化快取**與**嚴格 1 req/sec 限速佇列**。

---

## 支援匯出解析度矩陣

| 比例 | 1080p | 1440p | 2160p (4K) |
| :--- | :--- | :--- | :--- |
| `16:9` | `1920×1080` | `2560×1440` | `3840×2160` |
| `9:16` | `1080×1920` | `1440×2560` | `2160×3840` |
| `4:3` | `1440×1080` | `1920×1440` | `2880×2160` |
| `3:4` | `1080×1440` | `1440×1920` | `2160×2880` |
| `1:1` | `1080×1080` | `1440×1440` | `2160×2160` |

---

## 技術棧

- **桌面與前端**：Electron 35、React 19、TypeScript 5.7、Tailwind CSS v4、Zustand、Zod
- **地圖引擎**：MapLibre GL JS v5（原生 `globe` / `mercator` 雙投影）
- **相片與影音**：`exifr`、`heic-decode`、`sharp`、`ffmpeg-static`
- **建置與測試**：`electron-vite`、`electron-builder`（Windows NSIS）、Vitest

---

## 專案結構

```text
src/
├── assets/themes/       # 離線字體、SVG 裝飾與紙張紋理
├── main/                # Electron Main Process（IPC、相片匯入、Nominatim 快取、離屏匯出、FFmpeg）
├── preload/             # 安全的 ContextBridge API 暴露
├── renderer/            # React UI（工具列、主畫布、側欄時間軸、匯出視窗與彈窗）
│   ├── components/
│   ├── export/          # 離屏逐幀渲染專用 App
│   ├── hooks/
│   ├── services/
│   └── store/
├── shared/              # 前後端共用模組（確定性時間軸引擎、智慧鏡頭、比例常數、Schema、工具）
│   ├── constants/
│   ├── engine/
│   ├── schemas/
│   ├── types/
│   └── utils/
└── themes/              # 四大主題設定與 MapLibre 動態改色邏輯
```

---

## 使用方式（一般使用者）

若你是透過分享取得 Windows 打包檔（非開發者環境，不需安裝 Node.js）：

### 安裝或啟動
- **安裝版（`.exe`）**：執行安裝檔並依精靈完成安裝，再從桌面或開始功能表啟動 **Tour Recap**。
- **免安裝版（`.zip`）**：將壓縮檔完整解壓縮至任意資料夾（勿直接在壓縮檔內開啟），執行裡面的 **`Tour Recap.exe`** 即可使用。

> **Windows SmartScreen 安全提示**：由於本軟體為個人開源專案、未購買商業程式碼簽章憑證，首次執行時 Windows 可能顯示「Windows 已保護您的電腦」。請點選 **「其他資訊」→「仍要執行」** 即可繼續。

### 基本操作流程
1. **匯入相片**：將旅遊相片或整個資料夾直接拖放進視窗（支援 JPG、PNG、WebP、iPhone HEIC），或使用上方工具列「匯入」按鈕。
2. **整理時間軸與待定位**：系統會自動依拍攝時間與 GPS 群聚成景點節點；無 GPS 的相片會歸入側欄「待定位」，可點選地圖或搜尋地名補齊；亦可調整交通方式、停留秒數與地點名稱。
3. **選擇風格、比例與浮水印**：於上方工具列切換 3D/2D 投影、比例（`16:9` / `9:16` / `4:3` / `3:4` / `1:1`）與主題風格；於左側「畫面微調」面板調整資訊欄、相片卡片位置大小及「地圖版權浮水印」開關。
4. **匯出影片 / 儲存專案**：點選右上角「匯出」輸出 1080p–4K MP4 影片；專案可儲存為 `.tourrecap` 檔（僅記錄原圖路徑，不內嵌原圖），下次開啟可繼續編輯。

---

## 快速開始（開發者 / 從原始碼執行）

### 環境需求
- **作業系統**：Windows 10 / 11（x64）
- **執行環境**：Node.js 20 以上版本

### 安裝與啟動

```bash
# 安裝相依套件
npm install

# 啟動開發模式
npm run dev
```

### 常用指令

```bash
# 執行單元測試（Vitest）
npm test

# 型別檢查（Node + Web）
npm run typecheck

# 建置應用程式
npm run build

# 打包 Windows NSIS 安裝檔與免安裝 .zip（輸出至 release/）
npm run build:win

# 僅打包 Windows 免安裝 .zip（輸出至 release/）
npm run build:win:zip
```

> **Windows PowerShell 提示**：若執行原則阻擋 `npm.ps1`，請改用 `npm.cmd`（例如 `npm.cmd test`、`npm.cmd run build`）。

---

## 專案規格

完整設計與演算法規範請參閱 [SPEC.md](./SPEC.md)。

---

## 著作權與第三方聲明

本專案自身原始碼採 **MIT License** 授權，詳見 [LICENSE](./LICENSE)。

- **地圖圖資署名（ODbL 1.0）**：預設底圖與地理編碼使用 OpenFreeMap / OpenMapTiles / OpenStreetMap（Nominatim）。畫面右下角預設顯示「地圖版權浮水印」，可於左側「畫面微調」面板開關；若對外分享匯出影片，建議保持開啟。
- **內嵌開源字體**：本倉庫包含之 `ChenYuluoyan-2.0-Thin.woff2` 採 SIL OFL-1.1 授權，完整條款見 [OFL-ChenYuluoyan.txt](./src/assets/themes/fonts/OFL-ChenYuluoyan.txt)。
- **Copyleft 相依套件提醒**：`npm install` 下載之 `ffmpeg-static` 為 GPL-3.0-or-later（含 `libx264` / `libx265`），`libheif-js` 與 `sharp`（`libvips`）含 LGPL-3.0 元件。若您自行打包並公開散布安裝檔，請務必遵守相應 GPL / LGPL 條款。

打包後的安裝檔與免安裝版會將 `LICENSE`、`THIRD-PARTY-NOTICES.md` 與 `licenses/OFL-ChenYuluoyan.txt` 一併放入應用程式資源目錄（`resources/`）。完整清單與版權聲明請參閱 [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md)。
