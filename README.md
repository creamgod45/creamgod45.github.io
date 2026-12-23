# CreamGod45｜沒有邊的畫布

CreamGod45 的個人網站：<https://creamgod45.github.io/>

一張沒有邊的畫布，一條奶油。往下捲，擠花袋會一路擠過每個作品；拉遠看，那條奶油寫的就是 CreamGod45。

- **奶油是即時算出來的 3D**：沒有模型檔，也沒有用任何函式庫，只用瀏覽器內建的 WebGL 2。
- **「全部專案」和「開發筆記」每天自動更新**：GitHub Actions 抓公開的專案和部落格文章，不用改網頁。
- **G 上面的糖粒就是專案**：一顆一個，顏色是程式語言，新專案會自己多一顆。
- 便條可以拖；按「拉遠看」可以自己擠奶油；右上角可以換畫布的口味。

## 改內容

| 想改什麼 | 改哪裡 |
| --- | --- |
| 每一站的文字、36 個坑、關於 | `index.html` |
| 「全部專案」裡的中文名稱、說明、分類 | `data/notes.json`（沒寫的專案會用 GitHub 上的名字和簡介） |
| 不想列出來的專案 | `data/notes.json` 的 `hide` |
| 想列出來的 fork | 在 `data/notes.json` 的 `repos` 寫說明，就會出現 |
| 畫布的口味 | `assets/css/main.css` 最上面；名字要在 `boot.js`、`index.html` 也加一個 |
| 奶油寫的字 | `assets/js/cream/lettering.js` |
| 鏡頭停在哪裡 | `assets/js/cream/stops.js` |
| 便條、小旗、餅乾、草莓、櫻桃 | `assets/js/cream/toppings.js` |
| 分頁圖示 | `img/icon.gif` |

標題是 jf open 粉圓，只包含用得到的字。改了標題、按鈕或專案名稱後，如果有字變成別的字型，就照 `tools/subset-font.py` 開頭的說明重跑一次。

改了奶油或配料，沒有 3D 時用的圖（`img/stops/`）和分享預覽圖（`img/og.jpg`）也要重拍：在本機開 `tools/stills.html`，照檔名存回去。

## 自動更新

`.github/workflows/sync.yml` 每天早上 4:23 跑 `tools/sync.mjs`，內容有變才會 commit `data/`，然後請 GitHub Pages 重新發布。

- 因為機器人會 commit，**自己要推之前先 `git pull`**。
- 想馬上更新：到 GitHub 的 Actions 頁面按 Run workflow，或在本機執行 `node tools/sync.mjs`。
- 部落格連不上的時候會留著舊的清單，不會變空白。
- 這個 repo 連續 60 天沒有新的 commit，GitHub 會自動停掉排程。清單不再更新時，先到 Actions 頁面看是不是要重新啟用。
- 不想要自動更新：刪掉那個 yml 就好，網站照常運作。

## 在本機預覽

```sh
py -m http.server 8000        # macOS／Linux 用 python3
```

再打開 <http://localhost:8000/>。直接雙擊 `index.html` 不行。

| 網址參數 | 作用 |
| --- | --- |
| `?flavour=matcha` | 直接看某個口味（taro／berry／matcha／blueberry／cocoa） |
| `?fx=off` | 關掉 3D，每一站改放圖片 |

## 檔案

```text
index.html                 所有文字內容
404.html                   找不到頁面
assets/css/main.css        全部樣式，顏色也只寫在這裡
assets/js/boot.js          最先執行：決定口味、要不要開 3D
assets/js/main.js          捲動、拉遠看、鬆餅、清單
assets/js/projects.js      讀專案清單、糖粒的顏色
assets/js/cream/           3D 奶油（需要的時候才載入）
  lettering.js               名字的筆順
  stops.js                   每一站的鏡頭
  mesh.js                    把線條變成奶油、把形狀變成配料
  toppings.js                配料擺哪裡、怎麼動
  gl.js                      WebGL 小工具和著色器
  index.js                   鏡頭、影子、畫面、自己擠奶油
data/                      專案、筆記和中文說明
img/                       分頁圖示、分享預覽圖、沒有 3D 時用的圖
assets/fonts/              標題字型的子集
tools/                     維護用的小程式，網站不會載入
```

GitHub Pages 直接發布這個分支，沒有建置步驟。

## 效能和降級

- 大螢幕會限制解析度；跑不動會再降；鏡頭停下來後每秒只畫 30 張；被清單蓋住或切到別的分頁就停止。
- 系統開了「減少動態效果」、瀏覽器不支援，或自己關掉 3D 時，改成文字加圖片，內容一樣完整。沒有 JavaScript 也讀得到主要內容。

## 隱私

- 沒有第三方請求：字型、圖片、程式都放在這裡。沒有 cookie、沒有追蹤。口味和 3D 開關只記在自己的瀏覽器裡。
- 嚴格的 CSP：只准載入自己的檔案，不允許行內 script 或 style。外部連結都加 `rel="noopener noreferrer"`。

## 授權

- 程式：Apache License 2.0（`LICENSE`）。網站的文字和圖片 © CreamGod45。
- 標題字型 Cream Round 改自 [jf open 粉圓](https://github.com/justfont/open-huninn-font)，SIL Open Font License 1.1（`assets/fonts/Cream-Round-OFL.txt`）。
