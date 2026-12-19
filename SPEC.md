# Project Specification: Tour Recap (Windows Desktop Application)

請幫我開發一款名為 **Tour Recap** 的 Windows 桌面應用程式。這是一款類似 MapRecap 的旅遊足跡視覺化與影片製作工具，讓使用者匯入相片集後，自動解析拍攝時間與地理位置，在 3D 地球或平面地圖上動態重現移動軌跡與相片，並支援多種視覺風格與 1080p 至 4K 高畫質影片匯出。

---

## 1. 技術架構與環境要求 (Tech Stack)
- **桌面框架**：Electron + React + TypeScript + Vite（支援打包為 Windows `.exe` 安裝檔）。
- **地圖引擎**：MapLibre GL JS（v5 以上版本，利用原生 `globe` 與 `mercator` 投影無縫切換 3D 地球與 2D 平面地圖，不強制依賴付費 API Key）。
- **免費圖資與地名查詢**：
  - 底圖預設採用免 API Key 的開源向量圖磚（如 OpenFreeMap `positron` 或 `liberty`），並支援在設定中自訂圖磚來源。
  - 反向地理編碼（座標轉地名）採用 OpenStreetMap Nominatim API，必須實作**本機持久化快取**（相近座標共用快取）與**請求佇列限速**（嚴格遵守 1 req/sec，避免遭封鎖）。
- **相片解析與縮圖（Main Process 處理）**：
  - 於 Electron Main Process 使用 `exifr` 讀取 EXIF，支援 JPG、PNG、WebP 與 iPhone **HEIC** 格式（於 Node.js 端完成 HEIC 轉檔與預覽縮圖生成，避免前端解碼卡頓）。
- **影片匯出**：內建 `ffmpeg-static`，採用「Electron 離屏逐幀擷取 + 原始 BGRA 串流寫入 FFmpeg `stdin` 編碼為 MP4」，零暫存圖檔、不受螢幕解析度限制且無掉幀。

---

## 2. 介面佈局與畫面比例 (UI Layout & Aspect Ratios)
- **三區結構**：
  1. **頂部工具列**：專案新增/開啟/儲存、匯入相片、3D 地球 / 2D 平面地圖切換、畫面比例與橫豎切換、四種視覺風格切換、匯出影片按鈕。
  2. **中央主畫布（所見即所得預覽區）**：固定依所選比例顯示安全裁切框（Viewport），外圍以深色遮罩區隔。僅安全框內的地圖、軌跡、相片卡片與日期/地名 HUD 會進入影片輸出。下方提供播放/暫停、時間軸進度條（支援拖曳預覽 Scrubbing）與預覽倍速控制。
  3. **側欄時間軸（可收合）**：依時間順序列出所有地點節點（縮圖、日期時間、地名、經緯度），節點之間顯示交通方式與移動時間設定。
- **畫面比例與方向**：
  - 支援比例：`16:9`、`4:3`、`1:1`。
  - 支援方向：`橫式 (Landscape)` 與 `直式 (Portrait)`（對應 5 種畫布比例：`16:9`、`9:16`、`4:3`、`3:4`、`1:1`）。
  - 切換比例時，地圖畫布、相片卡片尺寸與 HUD 排版須自動響應縮放，嚴禁重疊或超出安全框。

---

## 3. 相片匯入、分群與時間軸編輯
- **批次匯入**：支援拖放整個資料夾或多選相片檔案。
- **自動擷取與例外處理**：
  - 自動解析 `DateTimeOriginal` 與 GPS 經緯度，並反查地點名稱（國家/城市/景點名）。
  - **無 GPS 相片**：自動歸類至側欄「待定位」區塊，使用者點擊後可直接於地圖點選座標或輸入地名搜尋補齊，補齊後自動依時間併入主時間軸。
  - **無拍攝時間相片**：退回檔案修改時間並加上警示標記，供使用者手動更正。
- **地點智慧群聚 (Clustering)**：
  - 拍攝時間相鄰且距離小於預設閾值（例如 200 公尺內）的多張照片，自動合併為同一個時間軸節點；點擊節點可展開調整照片順序、隱藏照片或拆分節點。
  - 播放抵達該節點時，多張照片依設定停留時間以輪播或卡片展開呈現。
- **時間軸編輯功能**：
  - 可修正任一節點的時間、自訂顯示地名、調整座標（支援於地圖拖曳圖釘），或新增/刪除無照片的純途經點。
  - **交通移動方式**：任兩個相鄰節點間可指定交通工具：`飛機`、`火車/高鐵`、`汽車`、`巴士`、`步行`、`船隻`、`無圖示`。飛機採用大圓高弧線呈現，其餘採平滑軌跡線，並於移動前端顯示對應載具 Icon。
  - **分段與全域速度控制**：每個移動區段可獨立調整移動秒數（如 0.5s–10s）或速度倍率（0.25x–4x），並提供全域速度統一縮放控制。

---

## 4. 確定性時間軸與智慧鏡頭縮放引擎 (Smart Camera Engine)

### 4.1 核心架構原則
- **嚴禁**在播放與匯出時依賴 MapLibre 非同步 `map.flyTo()` / `map.easeTo()` 或 CSS `transition` / `animation`。
- 建立純函式狀態機：`evaluateTimelineState(project, timeSec, viewport): FrameState`。
- 即時預覽、拖曳進度條與 4K 逐幀輸出全部共用此函式，鏡頭定位一律使用同步呼叫 `map.jumpTo({ center, zoom, pitch, bearing })`，確保預覽與匯出 100% 一致。

### 4.2 時間軸區段與球面大圓路徑 (Slerp)
- 將行程展開為連續不重疊的 `DWELL`（節點停留段，預設單張 2.0s，每多一張 +1.2s，可微調；期間可附帶極緩慢推進 `+0.12` Zoom）與 `TRAVEL`（區段移動段）。
- 移動段正規化進度 $u \in [0, 1]$ 套用緩動 $s = \text{easeInOutCubic}(u)$。
- 起點 $P_1(\phi_1, \lambda_1)$ 與終點 $P_2(\phi_2, \lambda_2)$ 轉為 3D 單位球面向量 $\mathbf{v}_1, \mathbf{v}_2$，計算夾角 $\Omega = \arccos(\text{clamp}(\mathbf{v}_1 \cdot \mathbf{v}_2, -1, 1))$ 與大圓距離 $D = 6371 \cdot \Omega\ (\text{km})$。
- 使用球面線性內插（Slerp）計算當前位置（當 $\Omega < 10^{-6}$ 直接回傳 $P_1$），天然避免跨 180° 換日線時反向繞地球：
  $$\mathbf{v}(s) = \frac{\sin((1 - s)\Omega)}{\sin\Omega}\mathbf{v}_1 + \frac{\sin(s\Omega)}{\sin\Omega}\mathbf{v}_2$$
- 軌跡 GeoJSON 依 $s$ 精確截斷至當前點；載具 Icon 朝向角依當前點至前瞻點 $s + \epsilon$ 的方位角（Forward Bearing）計算。

### 4.3 自適應鏡頭縮放演算法 (Anti-Bounce Smart Zoom)
MapLibre GL JS 在 Zoom 0 的世界基準寬度為 **512px**。依目前安全框 $(W, H)$ 與起終點計算每段縮放曲線：
1. **端點停留縮放 ($Z_{\text{stop}}$)**：預設 `13.5`（依節點群聚半徑微調，限制於 `[10.5, 15.5]`）。
2. **中段巡航縮放 ($Z_{\text{mid}}$)**：扣除上下左右各 22% 安全邊距得 $W_{\text{eff}} = 0.56 W, H_{\text{eff}} = 0.56 H$。計算最短經度差 $\Delta\lambda \in (0, 180^\circ]$ 與 Web Mercator 歸一化緯度差 $\Delta y = \vert{}y(\phi_2) - y(\phi_1)\vert{}$（$y(\phi) = \frac{1}{2} - \frac{\ln(\tan(\frac{\pi}{4} + \frac{\phi}{2}))}{2\pi}$）：
   $$Z_{\lambda} = \log_2\left(\frac{W_{\text{eff}} \cdot 360}{512 \cdot \max(\Delta\lambda, 10^{-5})}\right), \quad Z_{\phi} = \log_2\left(\frac{H_{\text{eff}}}{512 \cdot \max(\Delta y, 10^{-6})}\right)$$
   $$Z_{\text{mid}} = \text{clamp}\left(\min(Z_{\lambda}, Z_{\phi}),\ Z_{\min},\ \min(Z_{\text{start}}, Z_{\text{end}})\right)$$
   其中 3D 地球模式 $Z_{\min} = 1.6$，2D 平面模式 $Z_{\min} = 1.0$。
3. **同市區防暈眩規則**：計算凹陷深度 $\Delta Z_{\text{dip}} = \max(0, \frac{Z_{\text{start}} + Z_{\text{end}}}{2} - Z_{\text{mid}})$。若 $D < 2.0\text{ km}$ 或 $\Delta Z_{\text{dip}} < 0.8$，強制令 $\Delta Z_{\text{dip}} = 0$（不做拉遠彈跳）。
4. **平滑縮放曲線**：
   $$Z(u) = (1 - s)Z_{\text{start}} + s Z_{\text{end}} - \Delta Z_{\text{dip}} \cdot (\sin(\pi u))^{1.5}$$
5. **傾角與方位角**：預設 `bearing = 0`（保持北方朝上）；`pitch` 隨 $Z(u)$ 連續插值（$Z \le 5$ 時 `0°`，$Z \ge 12$ 時 `30°`，其間線性過渡）。

---

## 5. 四種視覺風格系統 (Visual Themes)

將四種風格（`tech`、`diary`、`retro`、`rococo`）實作為統一強型別設定檔（`src/themes/themeConfigs.ts`），同步控制地圖色彩、大氣、軌跡線條、相片卡片、字體、濾鏡與 HUD。

### 5.1 風格實作共用規則
1. **離線資源打包**：所有免費開源 `.woff2` 字體、紙膠帶/卷草雕花 SVG 與紙張紋理貼圖皆須打包於本機 `src/assets/themes/`，禁止依賴線上 CDN，確保繁體中文地名絕不退回新細明體。
2. **MapLibre 動態改色**：以開源向量底圖為基底，建立 `applyMapTheme(map, theme)` 於 `style.load` 後依圖層語意（`background`、`water`、`landcover`/`park`、`road`、`boundary`、`symbol`）批次執行 `setPaintProperty`，並於 3D 模式呼叫 `map.setSky(...)`。
3. **確定性隨機**：日記風的拍立得傾角與膠帶配色須以節點 ID 雜湊（Seed）固定計算，嚴禁使用 `Math.random()`，防止逐幀匯出閃爍。

### 5.2 四大主題詳細規範
1. **科技 (`tech`)**
   - **字體**：繁中 `Noto Sans TC`（400/700）＋ 英數座標 `JetBrains Mono`（400/600）。
   - **色票**：太空 `#050814`、海洋 `#081020`、陸地 `#0F172A`、綠地 `#16223A`、道路 `#1E293B`、邊界 `#334155`、地名 `#94A3B8`（外暈 `#050814`）；主強調 `#00F0FF`、副強調 `#3B82F6`；HUD `rgba(10,15,30,0.78)` 配字色 `#E2F1FF` / `#7DD3FC`。
   - **3D 天空**：`sky: #030712`, `horizon: #00B8D9`, `fog: #081020`, `atmosphere-blend: 0.85`。
   - **軌跡**：外光暈 `#00F0FF`（寬 8, blur 6, opacity 0.45）＋ 核心線 `#E0FFFF`（寬 2.5）；飛機線採 `#3B82F6` 光暈配 `#93C5FD` 虛線。
   - **卡片與轉場**：45° 切角（`clip-path`）、`1px solid rgba(0,240,255,0.75)`、外光暈與四角青色準星 SVG、底部顯示等寬時間與座標；快速縮放淡入。

2. **日記 (`diary`)**
   - **字體**：繁中 `LXGW WenKai TC`（霞鶩文楷繁體）＋ 標題 `ChenYuluoyan`（辰宇落雁體）＋ 英數 `Caveat`。
   - **色票**：背景 `#FAF6EE`、海洋 `#DCECF2`、陸地 `#F7F3E8`、綠地 `#DCE7D5`、道路 `#FFFFFF`（框 `#E6DEC8`）、邊界 `#C4B59D`、地名 `#5C5248`（外暈 `#FAF6EE`）；主軌跡 `#D96B43`（磚橘）、空/海運 `#4A7C7E`；HUD `rgba(255,252,245,0.94)` 配虛線框 `#CBBBA0`、字色 `#4A4036`。
   - **3D 天空**：`sky: #E6F0F5`, `horizon: #FFF6E5`, `fog: #FAF6EE`, `atmosphere-blend: 0.55`。
   - **軌跡**：底襯白線 `#FFFFFF`（寬 5, opacity 0.75）＋ 主虛線 `#D96B43`（寬 3, dasharray `[2.2, 2.2]`, round cap）。
   - **卡片與轉場**：拍立得白邊（`#FFFDF9`，下留白 `36px` 寫地名日期）、依 Seed 固定 `-3.5° ~ +3.5°` 傾角、頂端疊加半透明和紙膠帶 SVG（輪替 `#EBB48C` / `#B8CBB8` / `#C5D6E0`）；微彈跳貼上動畫。

3. **復古 (`retro`)**
   - **字體**：繁中 `I.Ming`（一點明體）或 `Noto Serif TC`（500/700）＋ 標題 `Playfair Display` ＋ 時間戳 `Special Elite`。
   - **色票**：背景 `#DFCFAF`、海洋 `#CBB994`、陸地 `#E6D7B9`、綠地 `#CFC59F`、道路 `#B89F74`、邊界 `#7C5D3B`、地名 `#3E2D1C`（外暈 `#E6D7B9`）；主軌跡 `#8C2F2B`（封蠟紅）、空/海運 `#2F4F4F`；HUD `rgba(235,222,195,0.92)` 配雙線框 `#5C442A`、字色 `#382818`。
   - **3D 天空與全畫面濾鏡**：`sky: #C4B18D`, `horizon: #E8D8B5`, `fog: #DFCFAF`, `atmosphere-blend: 0.65`；疊加紙紋/底片顆粒層（`opacity: 0.14, mix-blend-mode: multiply`）與深棕暗角 Vignette。
   - **軌跡**：外襯線 `#F2E6CE`（寬 5.5）＋ 主墨線 `#8C2F2B`（寬 2.5, dasharray `[4, 1.8]`）；雙環空心節點。
   - **卡片與轉場**：泛黃厚相紙框（`#F4EBD9` 配內細線 `#B59E7B`）、相片套用 `sepia(0.28) contrast(1.06) saturate(0.84)`、可加郵戳日期章；平穩淡入淡出。

4. **洛可可 (`rococo`)**
   - **字體**：繁中 `Noto Serif TC`（200/300, `letter-spacing: 0.08em`）＋ 英數 `Cormorant Garamond`（Italic 500/600）＋ 裝飾標題 `Cinzel Decorative`。
   - **色票**：背景 `#F6EFEA`、海洋 `#D6E4EC`、陸地 `#FBF6F2`、綠地 `#E3EBE2`、道路 `#EFE2DC`、邊界 `#D4AF6A`、地名 `#6B5A56`（外暈 `#FBF6F2`）；主軌跡 `#C9A25B`（香檳金）、點綴 `#E4B4B8`（牡蠣粉）；HUD `rgba(253,248,245,0.90)` 配金框 `#C9A25B`、字色 `#5A4644`。
   - **3D 天空**：`sky: #DCE8F0`, `horizon: #F8DCE0`, `fog: #F6EFEA`, `atmosphere-blend: 0.7`。
   - **軌跡**：底層粉金柔暈 `#E4B4B8`（寬 6.5, blur 3.5, opacity 0.5）＋ 主金線 `#C9A25B`（寬 2.5）；香檳金描邊菱形/珍珠節點。
   - **卡片與轉場**：象牙白底 `#FFFBF8` 配雙層金細框（外 `#C9A25B`、內 `#E2C78E`）、四角卷草雕花 SVG、粉褐柔光陰影、相片濾鏡 `brightness(1.04) contrast(0.95) saturate(0.92)`、對稱菱形線裝飾 HUD；優雅緩慢上浮淡入。

---

## 6. 專案儲存與載入 (`.tourrecap`)
- 儲存為 `.tourrecap`（JSON 格式專案檔），同目錄或專案快取區儲存已生成的縮圖與反向地理編碼快取。
- 紀錄內容：原圖本機路徑參照（不直接塞入原圖二進位檔，避免檔案肥大）、所有編輯後的節點時間/地名/座標/照片排序與隱藏狀態、交通方式、分段與全域速度、目前風格、畫面比例/方向、地圖投影模式（3D/2D）。
- 開啟專案時自動檢查原圖路徑是否存在，若偵測到檔案移動或遺失，提供「重新指定資料夾」批次修復流程。

---

## 7. 1080p 至 4K 離線逐幀渲染與 FFmpeg 匯出管線

### 7.1 解析度矩陣（全偶數像素，相容 `yuv420p`）
- **1080p**：16:9 (`1920x1080`) / 9:16 (`1080x1920`) / 4:3 (`1440x1080`) / 3:4 (`1080x1440`) / 1:1 (`1080x1080`)
- **1440p (2K)**：16:9 (`2560x1440`) / 9:16 (`1440x2560`) / 4:3 (`1920x1440`) / 3:4 (`1440x1920`) / 1:1 (`1440x1440`)
- **2160p (4K)**：16:9 (`3840x2160`) / 9:16 (`2160x3840`) / 4:3 (`2880x2160`) / 3:4 (`2160x2880`) / 1:1 (`2160x2160`)
- 影格率支援：`30 fps` / `60 fps`。

### 7.2 Electron 獨立 Offscreen 渲染視窗
- 匯出時於 Main Process 建立隱藏的離屏 `BrowserWindow`：`show: false, frame: false, enableLargerThanScreen: true`，`webPreferences: { offscreen: true, backgroundThrottling: false, contextIsolation: true }`，並共用主視窗 `session` 以復用圖磚 HTTP 快取。
- **Windows DPI 縮放防護**：必須呼叫 `exportWin.webContents.enableDeviceEmulation({ screenPosition: 'desktop', screenSize: { width, height }, viewSize: { width, height }, deviceScaleFactor: 1 })` 並設 `setContentSize(width, height)`，防止 Windows 125%/150% 系統縮放導致輸出尺寸異常。
- 載入專用純淨路由（如 `#/export-canvas`），僅渲染安全框內所有視覺層（地圖 + 軌跡 + 濾鏡紋理 + 相片卡片 + HUD）。
- 匯出頁面的 MapLibre 須設 `fadeDuration: 0`、`preserveDrawingBuffer: true`、`pixelRatio: 1`，並以 CSS 停用所有轉場：`* { transition: none !important; animation: none !important; }`。

### 7.3 逐幀同步握手與背壓串流
總幀數 $N = \lceil T_{\text{total}} \times \text{FPS} \rceil$，依序對 $k = 0 \dots N-1$ 執行：
1. Main 發送 `export:seek-frame`（`{ frameIndex: k, timeSec: k / fps }`）。
2. Offscreen Renderer 呼叫 `evaluateTimelineState`，同步更新 React UI（`flushSync`）與 `map.jumpTo()` / GeoJSON，等待地圖 `isStyleLoaded() && areTilesLoaded() && !isMoving()`（監聽 `idle` 並設 5000ms 防卡死超時），再等待連續兩個 `requestAnimationFrame` 且當幀所有相片完成 `img.decode()` 後回覆。
3. Main 呼叫 `exportWin.webContents.capturePage()`，檢核尺寸（不符時 `resize` 至精確 `width x height`），透過 `image.toBitmap()` 取得原始 BGRA Buffer 並斷言 `rawBgra.length === width * height * 4`。
4. 直接寫入 `ffmpeg-static` 子程序 `stdin`，並處理 Node.js Stream 背壓（`if (!stdin.write(rawBgra)) await once(stdin, 'drain')`）。
5. **FFmpeg 預設高相容參數**：
   ```text
   -y -f rawvideo -vcodec rawvideo -pix_fmt bgra -s <width>x<height> -r <fps> -i pipe:0
   -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p
   -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart
   <outputPath>.mp4
   ```
   （可選配自動偵測硬體編碼器 NVENC/QSV/AMF，初始化失敗則自動回退至 `libx264`）。
6. 進度回報使用最近 30 幀滑動平均估算 ETA；支援隨時「取消」，取消或異常時立即終止 FFmpeg、刪除殘檔並銷毀 Offscreen 視窗釋放記憶體。

---

## 8. 分階段開發與驗收計畫 (Phased Execution)

請嚴格依以下階段逐步實作，每階段完成並通過驗收後再推進下一階段，不要一次性盲目產生全部程式碼：

- **Phase 0（規劃確認）**：先提出完整目錄結構、資料型別架構、IPC 介面清單與關鍵依賴套件版本供我審核，確認後再動工。
- **Phase 1（框架與核心地圖）**：建置 Electron + React + TS + MapLibre GL 專案，完成三區介面、3D 地球 / 2D 地圖切換、5 種比例安全框。
- **Phase 2（相片解析與時間軸）**：實作 Main Process EXIF/HEIC 解碼與縮圖生成、Nominatim 快取與限速佇列、地點群聚、待定位補齊與時間軸完整編輯（含交通方式與速度設定）。
- **Phase 3（確定性時間軸與智慧鏡頭）**：實作 `evaluateTimelineState`、Slerp 大圓路徑、自適應防暈眩縮放與載具/相片同步播放與拖曳預覽。
  - *驗收*：測試「台北 → 東京（長距飛機）→ 淺草 → 晴空塔（短距 1.5km 步行）」與「東京 → 溫哥華（跨換日線）」，確認縮放平順、短距不彈跳、不反向繞地球。
- **Phase 4（四種視覺風格與專案管理）**：實作 `tech`、`diary`、`retro`、`rococo` 完整主題（含離線繁中字體與 SVG 裝飾）及 `.tourrecap` 存取與斷鏈修復。
  - *驗收*：3D/2D 切換風格皆即時生效、繁體中文地名無退回預設字體、5 種比例下 HUD 與相片框不重疊。
- **Phase 5（1080p–4K 離線影片匯出）**：實作 Offscreen 視窗、Windows DPI 修正、逐幀握手與 FFmpeg BGRA Pipe 串流、進度與安全取消機制。
  - *驗收*：在 1080p 螢幕上匯出 4K 16:9（`3840x2160`）與 4K 9:16（`2160x3840`）MP4，以 `ffprobe` 確認解析度、幀數、`yuv420p` 正確，且畫面色彩正常（無紅藍顛倒）、地名無模糊缺圖磚、無記憶體洩漏。

請先執行 **Phase 0**，回覆你的架構設計與套件清單供我確認。