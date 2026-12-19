# 第三方資產與開源授權聲明 (Third-Party Notices)

本專案（Tour Recap）之原始碼採 **MIT License** 授權（見 [`LICENSE`](./LICENSE)）。本倉庫未公開發行預編譯安裝檔；以下列出本倉庫直接包含的第三方資產、執行期呼叫的外部圖資服務，以及透過 `npm install` 下載的主要相依套件授權資訊。若有人自行打包或散布編譯後之安裝檔，請務必一併遵守各第三方元件（特別是 GPL-3.0 / LGPL-3.0 / OFL-1.1 / ODbL 1.0）的授權條款。

---

## 1. 本倉庫直接包含的第三方資產

| 檔案路徑 | 作品 / 作者 | 授權條款 |
| :--- | :--- | :--- |
| `src/assets/themes/fonts/ChenYuluoyan-2.0-Thin.woff2` | 辰宇落雁體 (ChenYuluoyan 2.0 Thin) — Copyright (c) 2021-2024 ChenYu-otf (`https://github.com/Chenyu-otf/chenyuluoyan_thin`) | **SIL Open Font License 1.1**（完整條款見 [`src/assets/themes/fonts/OFL-ChenYuluoyan.txt`](./src/assets/themes/fonts/OFL-ChenYuluoyan.txt)） |

---

## 2. 地圖圖資與地理編碼服務（ODbL 1.0）

- **OpenFreeMap**（`https://openfreemap.org/`）：預設免 API Key 向量底圖服務（`positron` / `liberty`）。
- **OpenMapTiles**（`https://openmaptiles.org/`）：向量圖磚架構。
- **OpenStreetMap & Nominatim**（`https://www.openstreetmap.org/copyright`）：底圖資料與反向地理編碼／地名搜尋 API。
  - 資料授權：**Open Database License (ODbL) 1.0**。
  - 強制署名文字：`OpenFreeMap © OpenMapTiles · © OpenStreetMap contributors`。
  - **影片匯出提醒**：軟體預設開啟「地圖版權浮水印」（可於左側「畫面微調」面板切換），對外分享匯出之影片建議保持開啟，或於片尾／說明欄標註 `© OpenStreetMap contributors`。
  - **Nominatim 使用政策提醒**：本程式已內建 1.1 秒限速佇列與本機快取。若改為多人或高頻率使用，請遵守 OpenStreetMap Foundation Nominatim Usage Policy（https://operations.osmfoundation.org/policies/nominatim/），並改用自架或商業地理編碼端點。

---

## 3. 字體套件（`@fontsource/*`，透過 npm 安裝，未提交至 Git）

以下字體套件會在 `npm install` 時下載，並於建置時打包進本地輸出目錄：

| 套件名稱 | 版權宣告 | 授權條款 |
| :--- | :--- | :--- |
| `@fontsource/caveat` | Copyright 2014 The Caveat Project Authors (`https://github.com/googlefonts/caveat`) | SIL OFL-1.1 |
| `@fontsource/cinzel-decorative` | Copyright 2012 Natanael Gama (`info@ndiscovered.com`), with Reserved Font Name `'Cinzel'` | SIL OFL-1.1 |
| `@fontsource/cormorant-garamond` | Copyright 2015 The Cormorant Project Authors (`github.com/CatharsisFonts/Cormorant`) | SIL OFL-1.1 |
| `@fontsource/jetbrains-mono` | Copyright 2020 The JetBrains Mono Project Authors (`https://github.com/JetBrains/JetBrainsMono`) | SIL OFL-1.1 |
| `@fontsource/lxgw-wenkai-tc` | Copyright 2024 The LXGW WenKai Project Authors (`https://github.com/lxgw/LxgwWenkaiTC`) | SIL OFL-1.1 |
| `@fontsource/noto-sans-tc` | Google Inc. | SIL OFL-1.1 |
| `@fontsource/noto-serif-tc` | Google Inc. | SIL OFL-1.1 |
| `@fontsource/playfair-display` | Copyright 2017 The Playfair Display Project Authors (`https://github.com/clauseggers/Playfair-Display`), with Reserved Font Name `"Playfair Display"` | SIL OFL-1.1 |
| `@fontsource/special-elite` | Astigmatic / `@fontsource/special-elite` | Apache-2.0 |

---

## 4. 主要相依函式庫與 Copyleft 提醒（未提交至 Git，由 `npm install` 下載）

### ⚠️ Copyleft（GPL / LGPL）套件

- **`ffmpeg-static`**（**GPL-3.0-or-later**）
  - 專案以獨立子程序（`child_process.spawn`）呼叫 `ffmpeg.exe` 執行影片編碼，該預編譯執行檔通常啟用 `--enable-gpl --enable-version3 --enable-libx264 --enable-libx265`。
  - 本倉庫僅提供原始碼，不含 `ffmpeg.exe`。**若任何人自行打包或公開散布內含 `ffmpeg.exe` 的安裝檔，須自行遵守 GPL-3.0 授權義務**（隨附 GPL-3.0 全文、版權聲明與對應原始碼提供方式），並自行評估 H.264 / H.265 編解碼器專利授權規定。
- **`heic-decode`**（ISC）及其相依 **`libheif-js`**（**LGPL-3.0**）
  - 用於解碼 iPhone HEIC/HEIF 相片。若公開散布打包版本，須隨附 LGPL-3.0 條款並保留使用者替換該元件之能力。
- **`sharp`**（Apache-2.0）及其 Windows 原生模組 **`@img/sharp-win32-x64`** / `libvips`（**Apache-2.0 AND LGPL-3.0-or-later**）
  - 用於影像縮放與 WebP 縮圖生成。若公開散布打包版本，須隨附對應 Apache-2.0 與 LGPL-3.0 條款。

### 其他主要寬鬆授權套件

| 套件名稱 | 授權條款 |
| :--- | :--- |
| `maplibre-gl` | BSD-3-Clause |
| `electron` | MIT |
| `react` / `react-dom` | MIT |
| `zustand` | MIT |
| `zod` | MIT |
| `exifr` | MIT |
| `lucide-react` | ISC |

完整相依套件授權請參閱各套件安裝後於 `node_modules/` 內之 `LICENSE` 檔案。
