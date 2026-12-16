# 更新紀錄 / Changelog

本專案版本號遵循 [語意化版本](https://semver.org/lang/zh-TW/);格式參考 [Keep a Changelog](https://keepachangelog.com/zh-TW/1.1.0/)。

## [1.5.11] — 2026-12-17
### 修正 Fixed
- **免費 Google 翻譯不再把一般句子翻錯。** 送出前的「慣用語改寫」清單（約 1000 條）大多有字面意思，會把 opened the door 改成 provided opportunities、rainy day 改成 financial hardship、can't stand up 改成 dislike intensely up。整份清單移除，只保留少數人工確認過的俚語。也不再把 killing myself 改寫成 overworking。
  The free engine no longer receives rewritten English. The ~1000-entry idiom list rewrote literal sentences; it is removed. Only a few hand-checked slang rewrites remain.
- **術語表不再把一般英文單字鎖成英文。** llama、palm、clip、rag、whisper、copilot、moonshot、Gemini（星座）等字只在 AI 相關內容、而且首字大寫時才保留原文；人名也只在首字大寫時保留。
  Everyday words that are also product names are kept verbatim only on AI pages and only when capitalised.
- **快取不會再塞滿儲存空間。** 翻譯快取以前只增不減，滿 10 MB 後單字本、Gemini 金鑰都存不進去。現在超過 30 MB 會從最舊的開始清掉，並申請 `unlimitedStorage`（不會跳安裝警告）。快取 key 改成 64-bit，不會再拿到別段的譯文。
  The cache is pruned oldest-first above 30 MB, `unlimitedStorage` is requested, and keys use a 64-bit hash.
- **Gemini 回傳句數不對時不再錯位。** 以前多了就截斷、少了就補空白，譯文會整段錯位或出現空白框，還會被永久快取。現在用 schema 鎖定句數，不對就整批改用免費引擎；只有一句空白時只重翻那一則。額度用完改用 Google 的結果存在 Google 的快取下，不會冒充 Gemini 譯文。
  Gemini replies with the wrong line count go to the free engine instead of being padded or truncated; fallback results are cached under the free engine's key.
- **翻譯請求有逾時。** Gemini 25 秒、Google 15 秒、Ollama 60 秒，逾時後改用免費引擎，不會再永遠停在「翻譯中…」。
  Requests time out (Gemini 25 s, Google 15 s) and fall back to the free engine.
- **Gemini 模型更新。** 圖片改用 gemini-3.1-flash-lite → 3.5-flash-lite → 2.5-flash-lite；2.5 系列只開放給以前用過的金鑰，新金鑰會失敗。不再送已棄用的 `temperature`。
  Image chain no longer starts on 2.5 models (closed to new keys); the deprecated `temperature` parameter is no longer sent.

## [1.5.10] — 2026-12（已發佈，原始碼於 1.5.11 補進 repo）
### 修正 Fixed
- X「顯示更多」改成一個替身連結，接在最後一句譯文後面。X 推文與個人簡介的選擇器放寬。LLM 遇到 5xx／逾時／網路錯誤也會整批改用免費引擎。

## [1.5.8] — 2026-11-03
### 修正 Fixed
- **Gemini 金鑰只留在這台電腦。** 不再寫進 Chrome 同步。這台電腦若已同步過金鑰，下次開啟時會搬到本機並從同步設定清掉。其他電腦需要再貼一次。金鑰只放在 HTTPS 的 `x-goog-api-key` 標頭，不放進網址。
  The Gemini key stays on this computer in `chrome.storage.local`. It is not written to Chrome Sync. A key already synced is moved locally on the next read and cleared from sync. Paste it again on other computers. The key travels only in the HTTPS `x-goog-api-key` header, not in the URL.
- **紀錄不印金鑰，也不印整段原文。** 擴充套件只接受自己送來的訊息。YouTube 字幕解實體時不再使用 `innerHTML`。
  Logs do not print the key or the full source text. Extension messages are accepted only from this extension. YouTube caption entity decoding no longer uses `innerHTML`.

### 新增 Added
- [PRIVACY.md](PRIVACY.md)、[SECURITY.md](SECURITY.md)，以及 [1.5.8 檢查報告](docs/security-audit-1.5.8.md)。GitHub 加上 CodeQL（`javascript-typescript`）與每週的 Dependabot。
  Privacy and security notes, plus the 1.5.8 audit. CodeQL (`javascript-typescript`) and weekly Dependabot.

## [1.5.7] — 2026-11-03
### 修正 Fixed
- **圖片翻譯先在本機認字，再把整段文字交給 Gemini。** 每一則條列各自一塊，藍色反白的字也會認。同一張圖再翻不用重送。認不到字時才把圖片送出。
  Image translation recognizes text locally, then sends the blocks as one Gemini text request. Each bullet stays its own block, including text on a blue highlight. The same image is cached. The picture is sent only when recognition finds nothing.

## [1.5.6] — 2026-11-03
### 修正 Fixed
- **字幕大小跟著播放器走。** YouTube 和 X 的字幕用畫面短邊的固定比例，小窗、劇院模式、全螢幕看起來一樣。字級設定是在這個比例上再放大或縮小。
  YouTube and X captions scale with the short side of the player, so a small window, theater mode, and fullscreen keep the same proportion. Font scale multiplies that size.

## [1.5.5] — 2026-11-03
### 修正 Fixed
- **圖片翻譯一段一塊，字級全圖一致。** 標題與每一則條列各自成塊。條列符號和粗體日期留在原位。底色取自圖片，英文不會從行間露出。
  Image translation uses one block per title or bullet, with one body font size for the picture. Markers and bold date labels stay in place. The fill comes from the image, so English does not show through the gaps.

## [1.5.4] — 2026-11-03
### 修正 Fixed
- **圖片譯文蓋住整段原文。** 每一段含最後一行和清單編號，底色不透明。中文較長時縮小字級。清單編號只出現一次。按住「原文」仍可看原圖。
  Each image translation covers the full source paragraph, including the last line and the list number, with an opaque fill. Longer Chinese shrinks to fit. The list number is drawn once. Holding “original” shows the picture again.

## [1.5.3] — 2026-11-03
### 移除 Removed
- **拿掉 1.5.2 的 Gemini 逾時自動改走免費翻譯。** 逾時或失敗都不再改用 Google。淨效果：選了 Gemini 就不會自動改走 Google。
  Removed the 1.5.2 timeout that switched later requests to Google. A Gemini timeout or failure no longer uses Google. Net effect: choosing Gemini does not fall back to Google.
### 修正 Fixed
- **X 影片不再同時出現兩套字幕。** 開啟 CC 且翻譯作用時，X 自己的字幕只隱藏顯示，字幕軌仍留著。畫面上只留我們的三種呈現。關掉翻譯或關掉 CC 後，X 的字幕恢復。
  While our captions are on, X’s own caption display is hidden and the text track is kept. Only our three views show. Turning translation or CC off restores X’s captions.

## [1.5.2] — 2026-11-02
### 變更 Changed
- **曾讓 Gemini 逾時後改走 Google，1.5.3 已整段移除。** 淨效果與 1.5.1 相同：Gemini 不會因為逾時自動改用 Google。
  This version briefly sent later batches to Google after a Gemini timeout. 1.5.3 removed that path. Net effect, same as 1.5.1: Gemini does not switch to Google on its own.

## [1.5.1] — 2026-11-02
### 新增 Added
- **工具列可選翻譯引擎。** Google 翻譯或 Gemini，與設定頁共用同一組設定。選了 Gemini 卻還沒有金鑰時，會提示前往設定填寫。已有金鑰時，安靜顯示模型名稱。
  The toolbar can choose Google or Gemini again, using the same settings as the options page. Gemini without a key points you to the key field. With a key, the model name is shown quietly.

## [1.5.0] — 2026-11-01
### 變更 Changed
- 下面把 1.4.25 至 1.4.55 之間、使用者看得到的變化收成一組。

### 網頁對照
- **逐行、逐句的雙語閱讀。** X 與 Reddit 開啟後即對照。LinkedIn 與其他網站按 Alt+A，或從工具列按「翻譯這個網頁」。
- **三種呈現。** 原文加譯文、只顯示譯文、只顯示原文。已經翻過的頁面再按 Alt+A，會在三者之間切換。
- **已經是目標語言的句子略過。** 目標是中文時，漢字為主的一行不再各抄一次。譯文去掉空白與標點後若與原文相同，也不顯示。一句英文裡夾著中文詞，仍會翻譯。
- **介面改稱「譯文」。** 目標語言不必是中文。對照、只顯示譯文、Alt+A 的提示都不再把譯文寫成「中文」。
- **換行。** 韓文在空白處斷行，不再把一個詞從中間切開。日文依禁則換行。中文維持原樣。
- **貼文仍逐句對照。** X 有 @、# 或網址時，不會把整則黏成一塊。LinkedIn 依換行或空白行分開的段落，各自出現譯文。

### 影片字幕
- **YouTube、Netflix 觀看頁，以及 X 推文裡的影片。** 字幕以原文與譯文對照，時間跟著播放。可選譯文在上或原文在上。燒在畫面像素裡、沒有文字可讀的字幕無法翻譯。

### 反白與單字本
- **反白翻譯。** 選取網頁文字後可看譯文。單字附簡短字義，以及那一句的譯文。可複製、朗讀原文、拖曳。按 Esc，或點頁面其他地方，卡片即關閉。輸入框不受影響。
- **單字本存在這台電腦。** 反白卡片上的星星寫入本機。設定頁可搜尋、排序、刪除，並匯出 CSV 或 TXT。

### 圖片
- **右鍵翻譯圖片。** 預設在本機辨識文字，再交給目前的翻譯引擎，不限次數。也可改用自己的 Gemini 金鑰看圖。譯文只蓋住被點的那張圖，不會改寫旁邊的網頁文字。

### 語言與外觀
- **翻譯成**繁體中文、简体中文、English、日本語、한국어、Español、Français、Deutsch。
- **介面語言八種**，或跟隨瀏覽器：繁體中文、简体中文、English、日本語、한국어、Deutsch、Français、Español。設定頁的外觀預覽跟著介面語言。
- **外觀。** 譯文樣式、譯文顏色、左側標記、淡底色與字級。拖動字級時，預覽立刻變大或變小。

### 引擎
- **預設免費 Google，免 API 金鑰。** Google 失敗時，同一段改問 Microsoft，仍免金鑰。可改貼自己的 Gemini 金鑰。
- **免費翻譯恢復同時送出，並改走較快的接口。** 一行仍是一行，排版不變。某一則被拒絕時，只重試那一則。

## [1.4.55] — 2026-11-01
### 修正 Fixed
- **免費翻譯改走較快的接口。** 譯文仍是同一行、同一句，排版不變。舊接口只在新的失敗時才用。

## [1.4.54] — 2026-11-01
### 修正 Fixed
- **免費翻譯恢復同時送出。** 拿掉每次請求之間固定的等待。只有某一則真的被拒絕時，那一則自己稍後再試。

## [1.4.53] — 2026-11-01
### 修正 Fixed
- **韓文譯文在空白處換行。** 不再把一個詞從中間切開。日文仍按禁則換行。中文維持原樣。

## [1.4.52] — 2026-11-01
### 修正 Fixed
- **外觀預覽跟著介面語言。** 韓文介面看到韓文譯文，日文、德文、法文、西班牙文、簡體也一樣。英文介面用繁體原文配英文譯文。
- **本機辨識不再把「Estimating resolution」記成錯誤。** 辨識仍可用。

## [1.4.51] — 2026-11-01
### 變更 Changed
- **譯文不再寫成「中文」。** 目標語言可以是任何語言。對照、只顯示譯文、Alt+A 的提示都改口。
- **介面語言。** 設定頁第一列，工具列圖示旁也有一顆小地球。跟隨瀏覽器，或改成繁體、簡體、英文、日文、韓文、德文、法文、西班牙文。換了立刻生效。

## [1.4.50] — 2026-11-01
### 移除 Removed
- **拿掉 AI 內容偵測。** 設定頁不再有這個區塊，已存的相關設定會在讀取時清掉。
### 修正 Fixed
- **已經是中文的段落不再各抄一行。** 一行裡漢字比例高，或只有幾個短的英文詞，目標是中文時就略過。譯文去掉空白和標點後若和原文一樣，也不顯示。英文句子裡夾一個中文詞仍會翻譯。

## [1.4.42] — 2026-11-01
### 修正 Fixed
- **工具列欄位之間留 16px。** 「翻譯成」和「譯文呈現」不再貼在一起。
- **未設定的顏色顯示灰色斜線。** 不再用紅色。自訂淡底色改成一圈彩虹環。

## [1.4.49] — 2026-11-01
### 新增 Added
- **X 推文可選的 AI 內容偵測。** 1.4.50 已移除。

## [1.4.48] — 2026-11-01
### 修正 Fixed
- **捲軸不再出現上下箭頭。** 單字本和反白小視窗用細圓角滑塊。

## [1.4.47] — 2026-11-01
### 修正 Fixed
- **點頁面任何地方都會關掉反白小視窗。** 左邊導覽列也算。同一段選取再點一下不會又彈出來。
### 變更 Changed
- **單字本列表自己捲動，大約五筆高。** 搜尋和匯出留在外面。
- **反白小視窗底下改成例句。** 選到的字用淺紫標出來，下面是那一句的中文。複製改到右上角的小圖示。

## [1.4.46] — 2026-11-01
### 變更 Changed
- **單字本每一筆是一張淡淡的圓角卡片，中間不再畫線。** 刪除改成滑過才出現的垃圾桶。
- **反白卡片補回拖曳握把和複製圖示。** 星星在未存時跟關閉一樣安靜；存了以後是一顆淺紫實心星。

## [1.4.45] — 2026-11-01
### 新增 Added
- **單字本。** 反白翻譯卡片上的星星把單字存在這台電腦。設定頁可以搜尋、排序、刪除、匯出 CSV 或 TXT。
### 修正 Fixed
- **淡底色包住整句。** 句尾的刪節號不再掉出色塊。句首的引號不再多出一塊空白。
### 變更 Changed
- **字體大小移到外觀，拖動時預覽立刻變大變小。**

## [1.4.44] — 2026-11-01
### 修正 Fixed
- **右鍵圖片翻譯不再改寫網頁文字。** 圖片只蓋住被點的那張圖。推文裡的字、小圖示不會再多出一塊譯文。已經是中文的段落不會再翻一次。
- **影片字幕合成一個框。** 中文和英文在原生字幕的位置，不再懸在英文上面。
- **免費引擎遇到忙碌會等一等再試，不會一直重試。** 還是不行就說明可以稍後再按，或改用 Gemini。
### 變更 Changed
- **設定頁的欄位拉滿卡片，下拉箭頭離右邊遠一點。** 淡底色的句尾標點不再把色塊撐得比較寬。預覽句子換成我們自己的。

## [1.4.43] — 2026-11-01
### 修正 Fixed
- **開關和色票只在控制項上能點。** 點文字或空白列不會切換。
- **恢復預設只回復外觀。** 引擎、語言、反白翻譯和金鑰不動。確認文案是「將外觀設定恢復為預設？」。
- **欄位間距一致。** Gemini 金鑰顯示時，模型和下一個欄位不再貼在一起。
### 變更 Changed
- **「圖片翻譯」改稱「右鍵圖片翻譯」。** 「劃詞」改稱「反白翻譯」，開關是「反白翻譯功能」。

## [1.4.41] — 2026-11-01
### 修正 Fixed
- **LinkedIn 貼文逐段翻譯。** `.update-components-text` 裡用換行或空白行分開的段落，各自在該行下面出現譯文。自動翻譯和點「更多」走同一條路。
### 變更 Changed
- **淡底色可以選色。** 自動是奶油／灰色，後面是幾個色相，最後是自訂。標記顏色和譯文顏色在「無」或「跟頁面」時顯示斜線，不再假裝有一個固定色。
- **外觀底部可恢復預設。** 會先確認。API 金鑰保留。
- **選取後立即顯示預設打開。**
- **工具列可選翻譯語言。** 影片字幕順序的名稱改清楚。

## [1.4.40] — 2026-11-01
### 修正 Fixed
- **淡底色不再把行距撐開。** 行高回到原本的 1.5。底色只留一點內距（`0.03em 0.3em`，圓角 `0.3em`），換行不會疊成深色帶。
- **暗頁不再出現黃底。** 淺色文字一律是灰色罩（`color-mix` 跟文字顏色走）。黃底只在確認是亮頁之後才加上。主題切換和捲動進畫面時會再判斷一次。

## [1.4.39] — 2026-11-01
### 修正 Fixed
- **淡底色換行不再疊在一起。** 開著淡底色時行高是 1.9，上下內距是 `0.16em`。14、15、16px 換行後兩塊底色之間留約 3px，半透明時不會疊成一條深色。

## [1.4.38] — 2026-11-01
### 修正 Fixed
- **貼文恢復逐句對照。** X 的段落再次各自翻譯，一句一個譯文。有 @、# 或網址時不再把整則貼文黏成一塊。LinkedIn 也回到一句一行。
- **設定頁拿掉頂端預覽。** 譯文樣式、譯文顏色、左側標記、標記顏色回到外觀。預設仍是跟頁面顏色、沒有左側標記、淡底色打開。已儲存的選擇會保留。「跟頁面顏色」可把字色改回繼承。
- **設定頁與工具列改成安靜的分層卡片。** 沒有霧面、沒有分隔線。區塊標題是「翻譯」「外觀」「劃詞」。左下角是 GitHub 圖示。
- **淡底色貼著文字。** 亮頁是 `rgba(255, 236, 170, 0.35)`，在白底上接近 `#FFF8E1`。暗頁是 `rgba(255, 255, 255, 0.16)` 的淺灰罩。
- **劃詞卡片改用同一套冷色。** 不再顯示引擎名稱。朗讀的是原文。

## [1.4.37] — 2026-11-01
### 修正 Fixed
- **新的 Gemini 金鑰可以貼上。** 不再檢查 `AIza` 開頭、長度或字元。只去掉前後空白和引號，再向 `GET /v1beta/models` 確認（`x-goog-api-key`，不消耗 generateContent）。200 為有效，400／401／403 為無效。
- **設定頁預覽的中文跟英文對齊。** 範例譯文不再因底色內距而向右縮。

## [1.4.36] — 2026-11-01
### 變更 Changed
- **譯文顏色跟原文。** 預設 `color: inherit`，不再強制金色、黑色或白色，也沒有左側標記。自己選過的顏色仍保留。影片字幕在沒有自訂色時維持白色。
- **淡底色預設打開。** 亮頁是約 `rgba(250, 235, 180, 0.45)` 的淡奶油色，暗頁是約 `rgba(255, 255, 255, 0.12)` 的半透明灰。底色貼著每一行文字，可以關掉。舊的金色預設會改成繼承原文，並把淡底色打開。

## [1.4.35] — 2026-11-01
### 變更 Changed
- **設定頁換成自己的版面。** 左側是標誌，右邊先是一篇即時對照，再往下是設定。工具列只留開關、翻譯和譯文呈現。金鑰貼上就檢查，旁邊是取得金鑰的連結。改了就存，沒有另外的按鈕。

## [1.4.34] — 2026-11-01
### 變更 Changed
- **譯文樣式回到 1.4.31。** 字級、`#f2d492`、左邊細條、影片字幕預設白色都跟原來一樣。1.4.32 的標記樣式和強調色色票拿掉了，不再改字色。
- **可選的譯文底色。** 預設關閉。打開後只在譯文文字後面加一層半透明底，亮頁是淡色、暗頁是淡白，寬度跟文字一樣，換行各包各的。
- **設定頁和工具列改用標誌的藍。** 白底、灰線、藍色按鈕和開關，不再用米金底。

## [1.4.33] — 2026-11-01
### 修正 Fixed
- **圖上的英文不再留殘字。** 每一行用完整的單字框蓋住，含信心不足但仍是字的部分，再留 2px。散點、格線不蓋。字級跟那一行的筆畫高度，標題維持大字。`EU27 average`、`US / average` 整組翻譯。圖例項目分開，不壓到色點。譯文若還夾著英文單字，就整行留白不蓋。

## [1.4.32] — 2026-11-01
### 修正 Fixed
- **圖上的中文跟原文一樣大，而且各就各位。** 散佈圖上同一列的標籤（瑞典、荷蘭、瑞士）不再被黏成一行蓋住整張圖。字級以辨識框的高度為上限，只會縮小來塞進寬度。彩色圖例和點被讀成的 `@`、`®`、`o`、`[J]` 會丟掉，信心不足的字也丟掉。數字、座標和 TX、FL、NY、CA、US 這類縮寫留著原圖。
- **劃詞卡片。** 選取文字末端出現圓形按鈕，點開後有原文、譯文、複製、朗讀、引擎名稱，可釘選、可拖曳，淺色和深色都看得到。不碰輸入框。
- **譯文標記。** 外觀改成淡底色、左邊細條、波浪底線、無標記，加上一排強調色。預設仍是左邊細條和 `#f2d492`，字級沒變。

### 變更 Changed
- **設定頁和工具列彈出視窗改成較短的卡片。** 拿掉雙擊單字翻譯（含「所有網站」授權）和清除快取按鈕。快取仍在內部運作。圖片翻譯的兩個選項改成「本機辨識（免費、不限次數）」和「Gemini 看圖（較準，每天約 20 次）」。

## [1.4.31] — 2026-11-01
### 修正 Fixed
- **圖片翻譯不再影響網頁翻譯。** 1.4.30 讓網頁的 Gemini 請求和圖片共用額度狀態，還會等圖片先跑完。圖片一失敗，X 上每則推文就變成「Gemini 沒有回傳譯文」。網頁翻譯改回 1.4.25 的單次請求（設定裡的模型，429 不重試，失敗改走免費 Google）。圖片維持本機 OCR，看圖額度只留在圖片自己的狀態。漫畫模式拿掉。

## [1.4.30] — 2026-11-01
### 新增 Added
- **圖片翻譯預設改為本機 OCR。** 先用 Tesseract 在電腦上讀出文字和位置，再把文字交給目前的翻譯引擎（預設免費 Google）。不消耗 Gemini 看圖額度。語言包第一次使用時從 jsDelivr 下載，核對 SHA-256 後存在 IndexedDB。辨識引擎跟擴充套件放在一起。
- **漫畫模式。** 右鍵多了「翻譯這張圖片（漫畫模式）」。會找淺色對話框，並把圖轉 90 度再認一次直排文字，譯文填回框裡。
- **劃詞翻譯。** 選取網頁文字後旁邊出現「譯」，點一下顯示譯文；單字附上簡短字義。可複製、可關閉。選項裡可關掉，或改成選取後立刻顯示。預設開啟，輸入框不受影響。
- **換了 Gemini 金鑰會重新計算額度。** 1.4.29 把「今日已用完」存在同一個位子，新金鑰也會被擋到太平洋時間午夜，而且那個中文錯誤對不上免費引擎的退回路線，所以每則推文都停在錯誤。現在額度跟金鑰的雜湊走，升級會清掉舊紀錄，金鑰一改也清掉。就算紀錄寫著用完，仍會先打一次最便宜的模型；真的 429 才改走免費 Google，頁面上不顯示額度錯誤。

## [1.4.29] — 2026-11-01
### 修正 Fixed
- **圖片翻譯不再連打已經用完的免費額度。** `gemini-3.5-flash` 一天只有 20 次，留給網頁翻譯。圖片預設改走 `gemini-2.5-flash-lite`；它沒有每分鐘額度時才用 `gemini-2.5-flash`。429 會分辨每日額度和每分鐘額度：每日用完的模型記到太平洋時間午夜（台北 15:00 或 16:00）直接跳過；每分鐘用完就改走還有餘額的模型，圖片才會依 `retryDelay` 自動重試。沒有回應標頭超過 15 秒就放棄該模型，整段最久約 20 秒。網頁翻譯在 3.5 用完後改走 flash-lite，並把同一批句子合併得更多。額度用完顯示「Gemini 免費額度已用完，將於 {time} 重置」；太頻繁顯示「請求太頻繁，n 秒後自動重試」。選項頁有額度狀態，以及「圖片翻譯模型」（預設自動）。

## [1.4.28] — 2026-11-01
### 修正 Fixed
- **圖片譯文改畫在原文的位置上。** 不再用一整塊黑底把中文堆在圖的上方。Gemini 回傳 `box_2d`（`[ymin, xmin, ymax, xmax]`，0–1000），對到畫面上的圖片（含 object-fit）。正文多行合成一段再翻譯，標題和標籤維持一行。純數字、年份、網址、@、型號不蓋。每個框向外留約一成高度，用圖邊緣的顏色填底，字色跟底反差，字型是 `--ibt-zh-font`。框不可用時才退回整片面板或圖下的文字。繁體用台灣用詞，並再跑一次簡轉繁。

## [1.4.27] — 2026-11-01
### 修正 Fixed
- **圖片翻譯不再把 API 錯誤或英文貼到圖上。** 1.4.26 會同時打兩個模型，而且把 Gemini 的 429 JSON 直接畫出來；較小的模型有時把英文原文放進譯文。現在一張圖只打一次：先用設定的模型（沒填就是 `gemini-3.5-flash`），429／5xx／逾時先等 `retryDelay` 再試一次，然後才依序換 `gemini-2.5-flash`、`gemini-2.5-flash-lite`。圖片最長邊縮到 1600px、JPEG 0.85。譯文若還是英文，改走免費文字翻譯，不會把英文當譯文。頁面上只顯示短句：「Gemini 請求太頻繁或額度不足，請稍後再試」。沒有金鑰時說明需要 Gemini 金鑰（這支 Chrome 沒有 TextDetector，不另包 tesseract）。疊在圖上的底改成幾乎不透明，蓋住底下的英文。

## [1.4.26] — 2026-11-01
### 新增 Added
- **右鍵「翻譯這張圖片」。** 只加了 `contextMenus` 權限。圖片在一般文件流、父層會跟著長高時，譯文放在圖片下方，樣式跟網頁譯文一樣。X 的圖片磚、固定高度的卡片、絕對定位的主圖改成疊在圖片上（半透明黑底、`#f2d492`、字級縮到放得下，太長就在框裡捲動）。再點一次選單或按 ✕ 關掉；按住或指到「原文」會暫時看到原圖。服務工作線先抓圖片；跨網域被擋時改由頁面畫到 canvas，再不行就截可見範圍裁切。送到 Gemini（你的 key；模型用設定裡的，否則 `gemini-3.5-flash`，慢了就同時問 `gemini-2.5-flash-lite`）。圖裡沒有文字時顯示「圖片中沒有可翻譯的文字」。

### 修正 Fixed
- **X 推文裡的 @、#、網址不再被翻掉。** 先前把連結的可見文字跟內文一起送去翻譯，還把軟換行拆成一行一句，所以 @帳號變成中文名、網址路徑被翻、`w/` 被拆成「帶/」。現在這些連結先換成記號，模型看不到帳號和網址；譯文回來後用原本的連結接回同一段。

## [1.4.25] — 2026-11-01
### 修正 Fixed
- **網頁譯文跟原文一樣大。** 一行高的句子（Threads 短回覆、Facebook 粗體標題）以前被當成「密列」縮到 85%，所以同一串裡短句比長文小。現在每個譯文塊用那個原文元素自己的 computed font-size，不再依行數、長短或寬度縮放。標題（h1–h6、role=heading，或比旁邊內文更大又是粗體）跟標題一樣大，而且不會小於內文，字重 600；內文維持 400。GitHub 列表標題仍收在那一列裡，但字級跟標題一致，不再另外縮小。顏色、左標、字型沒改。影片字幕的演算法沒動。

## [1.4.24] — 2026-11-01
### 修正 Fixed
- **Threads 含 @ 的回覆會翻。** 1.4.23 只把直接的 `<a>`／`<span>` 當成句中的小標籤。實頁上 @ 是 `div`（`display: inline-block`）包著 `a`，而且名字在 `<span translate="no">` 裡被拆成 `@` 和帳號。那個 div 被當成子區塊，整句就沒有翻譯單位。現在這種 div 留在句子裡，原文和譯文都保留 `@name`，連結仍可點。沒有 @ 的短回覆、X／LinkedIn／Facebook／GitHub 的切法沒改。沒有新增權限。

## [1.4.23] — 2026-11-01
### 修正 Fixed
- **Threads 短回覆和帶 @ 的貼文也會翻。** 1.4.22 只處理「翻譯」把長文拆開的情況。短句（Cool tweet bruh、Me too.）仍被字數門檻丟掉；@ 連結若自己成塊，句子也會被拆掉。公開頁的 `#scrollview` 還標了 aria-hidden，整欄可見貼文被當成隱藏。現在 Threads 上只要還有至少兩個英文字就翻，純表情、純 @、純網址不翻。GitHub 的短介面文字門檻沒改。

## [1.4.22] — 2026-11-01
### 修正 Fixed
- **Threads 貼文可以翻譯。** 繁中介面把「翻譯」畫成貼文區塊裡的 inline-block div，整段英文就不再是翻譯單位。現在這個按鈕和 `1/3` 計數留在原位、不進原文。threads.com 和 threads.net 只看貼文自己的文字，不因頁首的「串文」把英文貼文當成已是中文。沒有新增權限。

## [1.4.21] — 2026-11-01
### 修正 Fixed
- **Facebook 貼文最後一段不再漏翻。** 「顯示較少／查看更多」是段尾的 `div[role=button]`，先前被當成子區塊，前面的句子就沒有翻譯單位。現在這顆按鈕不算區塊，譯文只含句子本身，按鈕留在原位。展開「查看更多」後會再掃一次該則貼文。

## [1.4.20] — 2026-11-01
### 變更 Changed
- **設定頁拿掉「LinkedIn：展開貼文時翻譯」。** 展開貼文仍會翻譯，而且不能關掉。以前存成關閉的值會在讀取設定時刪掉。雙擊單字翻譯和清除快取沒動。

## [1.4.19] — 2026-11-01
### 新增 Added
- **Netflix 觀看頁字幕。** `www.netflix.com/watch/…` 讀畫面上的 `.player-timedtext`，把每一句翻成繁體中文，中文行在原生字幕上方，間距跟 X 一樣。預設只顯示我們的中文、原生英文字幕留著。選「原文＋中文」會改由我們畫英文並藏起 Netflix 那一行；選「只顯示原文」就關掉。字用 `--ibt-zh-font`，預設白色，自訂譯文色會跟著變。除錯：`localStorage.setItem('ibt-nf-debug','1')` 後看 `[IBT nf-cap]`。
- 設定頁沒有各站開關（X／YouTube 也沒有），所以沒有另加 Netflix 開關。瀏覽頁仍走一般 Alt+A，播放器控制列和字幕層不翻。

## [1.4.18] — 2026-11-01
### 變更 Changed
- **網頁譯文和左側標記的預設色改為 #f2d492。** 設定頁色票、預覽、沒有自訂顏色時的 CSS 變數都是這個顏色。影片字幕預設仍是白色。
- **存過舊預設藍 #6c7aff 的設定會清成「用預設」。** 其他自訂色照舊。清成空白後，網頁用新的金色、字幕回到白色。

## [1.4.17] — 2026-11-01
### 變更 Changed
- **所有中文譯文跟 YouTube 字幕同一套字。** 變數 `--ibt-zh-font`：`"YouTube Noto", Roboto, "Arial Unicode Ms", Arial, Helvetica, Verdana, "PT Sans Caption", "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", "Noto Sans CJK TC", sans-serif`，字重 400。推文、GitHub、LinkedIn、一般網頁、YouTube 標題與留言、以及 X／YouTube 影片字幕都用它。顏色、字級、位置沒改。
- **Windows 上的漢字是 Microsoft JhengHei。** YouTube Noto 與 Roboto 沒有漢字，而且只在 youtube.com 當網頁字型載入。清單裡下一個有漢字的是 Arial Unicode MS（有裝 Office 舊版才有）。一般 Windows 繁中 Chrome 沒有它，漢字落到 Chrome 的 zh-TW `sans-serif`，也就是微軟正黑體。Noto Sans TC 排在正黑體後面，避免裝了 Noto 的 Windows 跟 YouTube 字幕不一致。

## [1.4.16] — 2026-10-31
### 修正 Fixed
- **LinkedIn 的 Alt+A。** 快捷鍵有進到頁面。失敗點在掃描：繁體中文介面（導覽、「顯示翻譯」、讚／留言）落在 `<main>` 裡，整段被當成一篇中文文章，英文貼文全部跳過，所以畫面上什麼都沒有。現在 LinkedIn 只看貼文自己的文字；其他網站（含 GitHub）仍會略過包在中文文章裡的英文。主控台會印出腳本載入、按鍵、候選數、送出請求。
- **展開貼文才翻譯。** 點「更多 / …more」（看 class、aria、data，不限英文）後，把該則全文翻在內文下方，用網頁譯文的藍色，寬度跟卡片走。摺起來的預覽不會先翻。LinkedIn 自己的「顯示翻譯」不會再疊一層。設定頁「LinkedIn：展開貼文時翻譯」預設開啟。

## [1.4.15] — 2026-10-31
### 修正 Fixed
- **X 影片中文字幕改跟 YouTube 同一套字。** 字族是 YouTube Noto（沒讀到原生字幕時的同一組後備字）、字重 400、同一塊半透明底。網頁譯文仍是設定頁的藍色；影片字幕預設白色，有自訂譯文顏色時才跟著變。

## [1.4.14] — 2026-10-31
### 修正 Fixed
- **X 時間軸中文字幕改抬到英文整段的上方。** 內嵌播放器量到的 cue 盒子常常只是文字的底線，6px 會落在英文裡面。現在至少留出「行數 × 字級」的高度再加 6px；真的量到更高的字幕才再往上。除錯：在該頁主控台執行 `localStorage.setItem('ibt-x-debug','1')` 後重新整理，可見 `[IBT x-cap]`。
- **LinkedIn Alt+A。** 頁面自己的按鍵處理擋在隔離世界前面。現在於頁面世界、document_start、擷取階段先聽實體鍵 KeyA，再轉給翻譯程式。彈出視窗和瀏覽器命令也改走同一條。
- **譯文顏色。** 非 X 網站沒有載入樣式表，譯文就繼承頁面的白色，改顏色也只有 X 看得到。預設改為設定頁的藍色 `#6c7aff`，所有網站共用這個變數，設定變更不必重新整理。

## [1.4.13] — 2026-10-31
### 修正 Fixed
- **GitHub 不再把介面翻進版面裡。** 按鈕、導覽、搜尋框、快捷鍵提示、螢幕閱讀器隱藏文字不再翻譯。README、議題／PR 標題與留言、commit、倉庫說明仍翻譯；列表上的標題改成標題底下較小的一行，不把那一列撐破。
- **LinkedIn 的 Alt+A。** 有些鍵盤 Alt+A 送出的是「å」而不是「a」，快捷鍵又可能先被瀏覽器命令吃掉。現在用實體按鍵 KeyA 判斷，iframe 裡也聽得到。

## [1.4.12] — 2026-10-31
### 修正 Fixed
- **時間軸裡的中文字幕不再壓在英文上面。** 內嵌播放器的英文字幕常常是畫在影片上的 cue，量不到位置，舊的底部間距又剛好落在那一行裡。現在會先量字幕文字的實際範圍；量不到就按字幕行數和字級把中文抬到英文上方，間距仍約 6px。全螢幕本來量得到的算法沒改。

## [1.4.11] — 2026-10-31
### 修正 Fixed
- **X 影片字幕預設只顯示中文。** X 自己的 CC 已經有英文，所以重新整理後不再預設中英各一行、英文出現兩次。YouTube 和其他網頁的預設仍是原文＋中文。
- **譯文呈現會記住。** 先前這個選擇只寫在當下頁面的屬性上，重新整理就回到雙語。現在存進 chrome.storage，有選過的話以選過的為準（在 X 上選雙語也會藏起原生英文字幕，英文只留一行）。

## [1.4.10] — 2026-10-31
### 修正 Fixed
- **X 影片的「From 帳號」來源標籤不再被當成字幕。** 引用轉推影片左下角的來源名稱（例如 From AmericaAmerica）不會再被翻成「來自 …」蓋在畫面上。時鐘、觀看次數、GIF／ALT 徽章也不算字幕。只有 CC 開著、或畫面上真的有置中的字幕行時才顯示翻譯。
- **網頁翻譯不再寫進影片播放器。** `videoPlayer` / `videoComponent` 裡面的文字（來源標籤、控制列）不會插入譯文。同一個元素也不會被掛上兩層字幕。

## [1.4.9] — 2026-10-30
### 修正 Fixed
- **X 影片字幕尺寸**：字級改看播放器實際畫出來的寬高（取短邊，約 12–32px），不再用影片高度。直式小播放器（約 310px 寬）的中文會接近 X 自己的英文字幕大小，不再蓋住臉。字幕框最寬約影片的 90%，短句不會被拆成一個詞一行。
- **X 影片字幕位置**：只顯示中文時，中文行貼在 X 原生英文字幕上方，間距固定。英文換行、變高、放大或全螢幕時會跟著原生字幕重算，不會忽然飄到畫面中間。沒有原生字幕時才改錨在影片底部。雙語模式會藏起原生英文字幕，改由我們的中英框佔同一個位置，避免英文出現兩次。

## [1.4.8] — 2026-10-29
### 新增 Added
- **X 影片雙語字幕**：推文裡的影片在打開 CC 之後，會把整份 WebVTT 字幕先翻好，中文跟英文一起疊在畫面上，時間跟著播放走。內嵌、放大、全螢幕都會對齊影片本身。沒有字幕軌時，改看播放器畫出來的那一行英文字幕再翻。燒在畫面像素裡的字幕沒有文字可讀，無法翻譯。這條分支從 1.4.4 的行為出發（含當時只在安裝包裡的 YouTube 字幕單框樣式），不含 1.4.5–1.4.7 的速度與版面實驗。

## [1.4.4] —（已安裝的打包檔，原先未進 git）
### 改進 Changed
- YouTube 電影模式字幕改成單一底框（中英同一塊），中文預設白色。

## [1.4] — 2026-10-11
### 修正 Fixed
- YouTube 字幕請求節奏重寫：跑道不足 12 句才補、一次最多 16 句，正在播的那句先用 4 句小請求搶翻；10 分鐘播放約從 151 個請求降到 20 個。
- YouTube 免費引擎單句失敗不再拖累整批（只有全部失敗才報錯並暫停重試）。
- YouTube 的 Gemini 遇到 429 或無效回應時，該批自動改用免費 Google 翻，譯文存在 Google 自己的快取下。
- 雙擊查單字固定走免費 Google（保留字典卡，不耗 Gemini 額度）。
- YouTube 中文字幕改讀原生字幕字體，字重 500→400，中文行加 `lang` 屬性。
- X 推文的條列（`1.` `2)` `-` `•` 等）現在逐項獨立翻譯、譯文緊貼在該項下方，不再全擠成一坨；孤立的編號（如 `1.`）會黏回內容一起翻譯。
- Google 免費端點任何失敗（含 500、擋廣告導致的 Failed to fetch）都會備援 Microsoft，不再只顯示紅框。
- 雙擊查單字失敗時顯示實際錯誤原因（如 Gemini 429），不再只顯示「請再試一次」。

## [1.4.1] — 2026-10-19
### 修正 Fixed
- X 長推文最後一段重複出現：我們把文字節點切開後，X（React）展開全文時把新內容寫回原節點，留下切出的殘片造成重複。現在會記錄切出的殘片，偵測到原節點被改動就清掉殘片重新拆分；另外換行在句尾時不再做不必要的切割，重掃描不再累積空節點。

## [1.4.2] — 2026-10-21
### 改進 Changed
- YouTube 字幕改為「一句完整的句子」為一個單位：用自動字幕的逐詞時間軸切句，句子可跨越原本的字幕段落邊界，譯文整句一起翻、一起顯示，時間也跟著句子走（第一個字到最後一個字），句間停頓不再殘留上一句。
- 自動字幕的結束時間改跟著語音（最後一個字的時間），不再等 YouTube 那一行捲走才消失。
- 移除聲音標註：[Music]、[Applause]、(雷聲)、♪ 這類環境聲音標記不再顯示也不再送翻；混在句子裡的會只保留說話內容。
- 人工字幕沒有逐詞時間時，依字數比例推估；幾乎沒有句點的人工字幕（如歌詞）保留作者原本的切法。

## [1.4.3] — 2026-10-22
### 修正 Fixed
- 中文內容被「翻譯」成一模一樣的中文（看起來像重複）：語言判斷改版——先剔除網址、@提及、#標籤再判斷；中文比例改用「詞」計算（約 1.6 個漢字算一詞），達 30% 就視為中文不翻。中文句子夾英文人名、品牌、網址都不再被誤翻。
- X：整則推文以整體判斷，中文推文完全不動（連文字節點都不拆），簡體推文也不再被轉成繁體。
- 臉書等整頁翻譯：以整篇貼文為單位判斷，中文貼文裡的英文標題、人名、單行英文都不翻；同一動態裡的英文貼文照常翻譯。
- 譯文區塊裡只剩 @提及或網址的行會被濾掉，不再單獨顯示一行。
- 日文、韓文不受影響，照常翻譯。

## [Unreleased]

## [1.3.21] - 2026-10-10

### 改善 Improved
- **速度優化**：X 改為只翻譯捲到的範圍（上下預取）；翻譯批次縮小為 10 句／1600 字元、收集視窗 60ms；節流改自適應（平時 250ms、被限流退回 1200ms 60 秒）；Gemini 遇到 429 不再重試等待、直接降級免費引擎；service worker 新增 `[IBT] gemini` 計時 log。
- **設定頁大整理**：翻譯引擎只剩 Google 翻譯（免費）與 Gemini（自填 key）；移除站點開關、「只翻譯可見範圍」與「持久化快取」改為永遠開啟；「清除翻譯快取」保留並移到進階；目標語言只剩繁體／簡體中文、來源語言固定自動偵測；舊引擎設定載入時自動歸位 Google。
- **權限瘦身**：manifest 移除 OpenAI／localhost／127.0.0.1 host 權限；設定頁隱私文案改為實話（API key 存於 Chrome 設定同步）。
- 本次為將 1.3.20 打包檔上的兩輪改動（速度優化、UI 整理）移植回原始碼，之後 build 不會再蓋掉。

## [1.3.20] - 2026-10-07

### 改善 Improved
- **Gemini 翻譯大幅加速**：Gemini 3 預設 thinking 等級是 `high`（最高推理深度），翻譯任務根本不需要推理，白白吃掉大量等待時間（尤其 TTFT）。現在對 Gemini 3 系列模型送出 `thinkingConfig: { thinkingLevel: 'minimal' }`（官方定義：Flash 專用，實務上等於不思考），模型、key、設定都不用動，翻譯品質不變、速度明顯提升。非 3.x 的模型字串不送此參數；絕不與 `thinkingBudget` 混用（API 會 400）。

## [1.3.19] - 2026-09-27

### 修正 Fixed
- **其他網站 Alt+A 真正修復**：根因是 `activeTab` 權限。原版靠 `chrome.commands` 觸發時 Chrome 自動授予 `activeTab`，SW 才能 `executeScript`。1.3.18 的 content-script→SW 訊息路徑**不會**授予 `activeTab`，導致 `executeScript` 被拒。1.3.19 改為 `alt-a-global.js` 直接在頁面內實例化 `UniversalTranslator`（跟 `universal-inject.js` 同一套邏輯），不經過 SW、不需要額外權限。

## [1.3.18] - 2026-09-27

### 修正 Fixed
- **其他網站 Alt+A 修復**：新增 `alt-a-global.js`（520 bytes），在所有 http/https 網站注入，只監聽 Alt+A 並轉發給 SW。SW 用同一套 `handleAltA` 邏輯注入通用翻譯。不再依賴 `chrome.commands` 綁定（ID 變更就失效的問題）。X/Reddit/YouTube 由 content.js 直接處理，alt-a-global 自動排除避免重複。

## [1.3.17] - 2026-09-27

### 修正 Fixed
- **恢復 Alt+A keydown 直接監聽**（1.3.14 誤刪）：content script 直接監聽 Alt+A 按鍵，不依賴 `chrome.commands` 綁定。SW 命令若也有觸發，用時間戳去重，確保單次按鍵只切換一次。這是 1.3.10–1.3.13 在 X 上能用的真正原因。

## [1.3.16] - 2026-09-27

### 修正 Fixed
- **移除 1.3.15 的固定 key**：key 造成新 ID，反而讓問題更糟。回到與原版相同的路徑 ID 機制。
- **真正的解法**：把 1.3.16 解壓後**覆蓋到原本能用的原版同一個資料夾**（路徑不變 → ID 不變 → Alt+A 綁定保留），然後在 `chrome://extensions` 按重新載入。Alt+A 程式碼與原版一字不差，ID 相同就一定能用。

## [1.3.15] - 2026-09-27

### 修正 Fixed
- **固定擴充功能 ID**：manifest 新增穩定的 `"key"`，之後所有版本共用同一個 ID（`glbjnfimcajjenihimblfaponejbkoph`）。之前每次解壓到不同資料夾就會產生新 ID，導致 Alt+A 綁定失效——這是 1.3.14 按 Alt+A 沒反應的真正原因（程式碼與原版一字不差，問題在 ID 一直變）。現在綁一次 Alt+A，永久有效。
- Key 保存在 `~/workspace/ext-work/.keys/extension-key.txt`，未來打包必須用同一個 key。

## [1.3.14] - 2026-09-27

### 修正 Fixed
- **Alt+A 完整回歸 GitHub 原版**：`service-worker.ts` 的 `onCommand`、`universal-inject.ts`、`index.ts` 的 Alt+A 訊息處理、`popup.ts`、`popup.html` 已用 `diff` 驗證與原版一字不差（僅版本號不同）。1.3.10–1.3.13 期間加的 keydown 監聽、捲動保護、try/catch 錯誤條、快捷鍵檢測、`{ok}` 回傳值全部移除。
- 今天的翻譯優化全部保留：st2t 繁簡校正、韓文 echo 偵測、Gemini pacing/batch、429 自動降級、parse error 降級、textContent 效能。

## [1.3.13] - 2026-09-27

### 修正 Fixed
- **撤掉 1.3.12 的 `<all_urls>` 授權按鈕**：使用者指出原版不需要授權，應回歸原做法。經比對 GitHub 原檔，`manifest` 權限與 SW 注入路徑確實一模一樣——問題不在授權。
- **Alt+A 快捷鍵綁定檢測**：X 上 Alt+A 能用是因為 content script 直接監聽按鍵（不經 `chrome.commands`）；一般網站必須走 `chrome.commands`，若快捷鍵在 `chrome://extensions/shortcuts` 被解除綁定或衝突，Alt+A 會靜默無效。popup 現在會用 `chrome.commands.getAll()` 檢查，若未綁定就顯示紅字警告，引導去手動綁定。
- **Gemini 降級修復**（1.3.12 的實質修復保留）：`onBatchFallback` 明確從免費 Google 引擎開始（Google 塞車轉 Microsoft），不再用已耗盡的 gemini 重試；LLM 回傳無法解析也不再顯示手動重試，直接走免費引擎補完。

## [1.3.12] - 2026-09-27

### 修正 Fixed
- **Alt+A 在非自動網站（BBC、日文站等）真正可用**：popup「翻譯這個網頁」按鈕一直可用，但 Alt+A 沒反應——原因是 popup 點擊會授予 `activeTab`，而鍵盤快捷鍵從 SW 發起的 `chrome.scripting` 注入拿不到執行權限，只能靜默失敗。現在 popup 新增「🔑 授權 Alt+A 在所有網站運作」按鈕（可選 `<all_urls>`，按一次即可）；授權後 Alt+A 在任何網站都能整頁翻譯。未授權時按 Alt+A 會在圖示顯示 `!` 提示去授權。
- **Gemini 429／壞回應自動降級修復**：之前 `onQuotaError` 用 `settings.provider`（仍是 gemini）重試，根本沒降級，長串文下半部直接顯示「翻譯失敗」按鈕。現在明確從免費 Google 引擎開始（Google 塞車再轉 Microsoft）。另新增：LLM 回傳無法解析（`Could not parse translations`）也不再顯示手動重試，直接走免費引擎補完。

## [1.3.11] - 2026-09-27

### 修正 Fixed
- **Alt+A 切換視圖不再亂跳捲動**：顯示／隱藏數百個翻譯區塊會干擾 Chrome 的捲動錨定（回報：切到「原文+中文」時頁面被甩到最下方）。現在切換前記住捲動位置，切換後兩個 animation frame 內若位置跑掉就還原。三條路徑都修：content script 按鍵監聽、SW 轉發訊息、SW stale-tab DOM fallback；通用注入（非自動網站）的第二次以後 Alt+A 也一樣。
- **通用注入（BBC 等非自動網站）失敗不再靜默**：`universal-inject.ts` 全程 try/catch，任何地方拋錯都會在頁面內顯示紅色錯誤條（含訊息），並回傳 `{ok:false}` 給 SW 記錄；SW 會驗證注入結果，不再以為成功。
- **通用掃描效能**：`collectUnits` 改用 `textContent` 取代 `innerText`（後者每次呼叫強制 reflow，在 BBC 這種重型頁面會讓首次掃描卡住數秒、使用者以為 Alt+A 沒反應）。可見性已由 `getComputedStyle`／`getClientRects` 把關，`textContent` 不會誤抓隱藏文字；`linkDensity` 與 universal fallback 同步改。
- **立即回饋**：通用模式 `activate()` 先顯示「整頁雙語已開啟」toast 再跑掃描，避免重型頁面掃描期間零回應。

## [1.3.3] - 2026-09-27

### 新增 Added
- **免費翻譯自然度優化**（三層）：
  - 英文預改寫（`src/core/paraphrase.ts`）：免費引擎翻譯前，先把社群慣用 idiom 改寫成 plain English（`with zero proof`→`without any evidence`、`paycheck talking`→`business bias`、`fuck around and find out`→`try it yourself and find out`、`touch grass`→`go outside` 等）。只做英→英改寫（注入中文會破壞 Google 語言偵測）；顯示的原文與術語校正仍用未改寫的句子。
  - 人名保留：常見英文名字（matt、john、sarah…約 70 個）＋科技圈人名（Chamath、Elon、Vitalik、Balaji）不再被音譯。
  - 社群用語：`account` 在非金融上下文譯為「帳號」而非「帳戶」；補 Google zh-TW 偶發簡體詞（进行→進行，詞級修正）。

## [1.3.2] - 2026-09-27

### 修正 Fixed
- **LLM 繁簡字形修正**：Gemini／OpenAI 翻譯偶爾會漏出簡體字（prompt 寫了 Traditional Chinese 仍會發生，免費引擎無此問題）。system prompt 新增硬性字形規則：繁體目標要求「全篇繁體、絕不輸出簡體字」，簡體目標亦有對稱規則。
- LLM 快取命名空間加版本（`#prompt-v2`）：prompt 更新後，舊的快取譯文自動失效重翻，避免之前混入簡體的譯文一直被拿出來用。

## [1.3.1] - 2026-09-27

### 新增 Added
- 術語表新增社群／幣圈流行詞：`Ai`→`AI`、`@Muse` 保留原文、`gm`→`GM`、`gn`→`GN`、HODL、frens、wagmi/ngmi、DYOR、NFA、degen、ATH、FOMO、FUD、rekt、`meme coins`→`迷因幣`、`airdrop`→`空投`、`stablecoin`→`穩定幣`、`bull/bear market`→`牛市`/`熊市`、`on-chain`→`鏈上`、vibe coding 保留原文。
- 術語邊界改用 `(?<!\w)`／`(?!\w)`，讓 `@muse` 這類以非英數字開頭的詞也能正確命中。

### 修正 Fixed
- **Gemini／OpenAI 429 自動重試**：遇到限流（429）或 503 時自動重試最多 3 次（指數退避＋抖動，並尊重伺服器回傳的 Retry-After），社群頁面一次載入大量貼文時的短暫限流會自動恢復，不再直接顯示失敗。
- 限流失敗的錯誤訊息改為友善中文提示，不再顯示原始 JSON。

## [1.3.0] - 2026-09-27

### 新增 Added
- **免費翻譯術語校正**：內建 AI／科技術語表（模型、公司、專有名詞＋常見技術詞），Google／Microsoft 免費引擎翻譯完後自動校正術語（例如「開放重量機型」→「開放權重」、「知識萃取」→「知識蒸餾」、「專家混合」→「混合專家」）。雙擊查詞命中術語時直接回傳、不耗 API。第一次遇到的術語才會多一次查詢，之後都走快取。
- 術語校正只對繁體中文目標啟用；一般文章、網址、Email 不受影響。

### 變更 Changed
- Microsoft 免費引擎改用 Edge 單步免金鑰端點（`edge.microsoft.com/translate/translatetext`），舊的兩步授權流程已失效；移除 `api-edge.cognitive.microsofttranslator.com` 權限。
- Gemini 預設模型改為 `gemini-3.5-flash-lite`（高品質可選手動填 `gemini-3.8-flash`）。

### 修正 Fixed
- 免費引擎快取鍵加入術語表版本，舊的未校正譯文會自動重新翻譯校正。

## [1.2.0] - 2026-06-23

### 新增 Added
- 翻譯品質提升:新增頁面上下文感知,專有名詞與產品名翻譯更準確。
- Twitter/X 推文改為段落分組翻譯,跨行語意更連貫。

### 變更 Changed
- LLM 引擎(Gemini/OpenAI/Ollama)依場景分用散文/字幕語氣。

### 修正 Fixed
- 改善 Reddit 長篇貼文對照穩定度(修正偶發重複),網址不再被當作譯文。

### 隱私 Privacy
- 本次無新增權限、無新增資料蒐集。

## [1.1.2] - 2026-06-22

### 新增 Added
- **第二個免費引擎:Microsoft 翻譯(免 API 金鑰)**:作為 Google 免費端點的後備。當 Google 免費端點偶爾被限流(403/429)時,背景 service worker 會自動改用 Microsoft 端點再試一次,讓「永遠免費、免金鑰」更穩。設定頁與 popup 的「翻譯引擎」可直接選用,與 Google 並列、同樣免 key。
- **「翻譯任何網頁(Alt+A)」改用通用版面偵測**:不再只認 `<p>/<li>/<h*>` 等語意標籤,改以 `getComputedStyle` 判斷區塊/行內、找出真正含文字的最低區塊。現在能在以 `<div>`/`<span>` 排版的現代網站(Facebook、Mastodon/Truth Social 等)正確抓到貼文內文,而不再只是把整段倒在最底或抓錯東西。
- **內容 vs 介面雜訊的判斷**:以「地標區域(nav / aside / 側欄)＋ 連結內短文字(人名 / 導覽)＋ 連結密度」過濾,避免翻到作者名、追蹤鈕、導覽列;標題的譯文會比照原文字級顯示。

### 變更 Changed
- 預設引擎仍為 Google,使用者無感;Microsoft 僅作為自動後備或手動選用。

### 修正 Fixed
- 整頁翻譯在 React / SPA 網站(會重繪、虛擬化)上重複插入譯文區塊的問題:改用「來源節點對應 ＋ 相鄰比對 ＋ 內容指紋」的去重,並讓 MutationObserver 只重掃變動的子樹(改善長列表效能)。
- 整頁翻譯誤翻隱藏元素(`visibility:hidden`、0 尺寸的無障礙 / 佔位節點),導致頁面上方堆出一排雜訊區塊的問題。
- 關閉擴充功能時,注入的譯文未被隱藏的 CSS 問題(`data-ibt-enabled` 規則因多餘逗號而失效)。

## [1.1.1] - 2026-06-22

### 新增 Added
- **雙擊單字浮窗**:在任何網頁雙擊單字(或反白詞句),選取處會浮出小視窗 —— 原文＋🔊 朗讀、中文翻譯,單一單字還會顯示**字典卡**(詞性＋多個釋義)。沿用既有的免費 Google 引擎與快取管線;朗讀使用瀏覽器內建、免費的 `speechSynthesis`,並依偵測到的來源語言挑選語音(挑不到用預設)。視窗以 Shadow DOM 隔離,不受網頁 CSS 汙染,並會在靠近邊緣時自動翻轉、點外/Esc/捲動時關閉。
- 此功能**預設關閉、維持最小權限**:於「完整設定 → 進階」開啟,開啟時才請求「在所有網站執行」(`<all_urls>`)的選用權限並動態註冊 content script;關閉時會一併撤除該權限。可編輯欄位(輸入框、textarea、contenteditable)中的選取不會觸發。

### 修正 Fixed
- X 推文按「顯示更多」展開後,現在會偵測到原文變長並重新翻譯完整內容(先前展開後仍停留在截斷版的翻譯)。

## [1.1.0] - 2026-06-22

### 新增 Added
- **多語言來源**:自動偵測任何來源語言(韓文、日文、泰文…)並翻成中文;新增「來源語言」設定(預設 `auto`)。先前僅支援英文來源。
- **Alt+A 三段顯示循環**:原文 → 只顯示中文 → 原文+中文,純 CSS 即時切換、不需重新翻譯;popup「譯文呈現」會同步反映當前狀態。
- **「翻譯這個網頁」保留原文**:逐段插入譯文(與 X/Reddit 一致),三種顯示模式皆可純 CSS 切換。
- **X 文章(長文 Articles)**:標題與內文現在會翻譯。
- **自動跳過已是中文的內容**:X / Reddit / 整頁翻譯遇到本身已是中文(含簡體)的文字會跳過,避免中文→中文的重複對照。
- **可自訂譯文左側標記**:線條 / 粗線 / 虛線 / 隱藏,以及自訂顏色(設定頁即時預覽)。
- 句子分割改用瀏覽器內建、locale-aware 的 `Intl.Segmenter`(更適合中日韓,供 LLM 引擎使用)。

### 變更 Changed
- Reddit 貼文標題的譯文移至標題正下方(先前會跑到貼文最底部),並略為放大字級。

### 修正 Fixed
- 韓文 / 日文等回傳空白、翻不出來的問題。
- X 推文恢復逐行對照;「只顯示中文」現在會正確隱藏原文。
- Reddit 標題無限重複翻譯的迴圈。
- X 文章重複翻譯(向上層層擴散)的迴圈。
- 擴充功能更新 / 重載時的「Extension context invalidated」錯誤改為優雅處理:停止 YouTube 字幕迴圈、顯示「請重新整理此頁面」提示、不再洗錯誤訊息。

## [1.0.0] - 2026-06-21

### 新增 Added
- 首次發佈。X / Twitter、Reddit、YouTube 逐行雙語對照;一鍵整頁翻譯(`Alt+A`)。
- 預設使用免費 Google 翻譯端點(免 API 金鑰);可選 OpenAI / Gemini / 本地 Ollama。
- 繁體 / 簡體中文切換;多種譯文樣式(底線、框線、醒目、學習模式…);可調顏色與字體大小。
- 最小化權限(`activeTab` + `scripting`),金鑰與快取僅存於本機。
