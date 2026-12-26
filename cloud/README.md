# PriceBee 雲端版

本版本以 ChatGPT Sites 的身分驗證、D1 與 R2 運作。Sites 的正式網址及專案識別資訊保留在私人部署環境。儲存庫中不包含登入憑證、網站存取權杖、商品或私人照片。

- cloud/build.mjs 會將 web/ 下的共用介面與商品指令組合成單一 Worker，並接上瀏覽器備份與圖片處理。
- cloud/worker.js 只適合置於 Sites 身分閘道後方。請勿直接公開至可自行偽造 oai-authenticated-user-id 標頭的服務。
- drizzle/0000_library.sql 建立雲端資料表。每份資料用登入身分區隔，寫入同時檢查版本。商品與設定的 JSON 合計上限為 1.8 MB。R2 照片獨立儲存，每張上限 10 MiB，支援 WebP、PNG 和 JPEG。
- 尚未匯入或已移除的照片可能保留在私人儲存空間。備份只收錄目前資料參照的圖片。備份會使用瀏覽器記憶體，資料量大時建議使用電腦。
- 第三方圖片來源可能限制存取。無法儲存時，請改用圖片上傳功能。

## 開發與發布

使用 Node.js 24，從專案根目錄執行以下指令，無需額外套件。

~~~powershell
node cloud/build.mjs
node cloud/test.mjs
node cloud/test.mjs --preview
~~~

管理預覽使用本機 8936 埠，另可執行 node cloud/test.mjs --guest-preview 在 8937 埠測試訪客流程，使用暫存的測試身分、記憶體 SQLite 和圖片替身，關閉後資料會消失。請勿在正式環境執行預覽伺服器。編譯檔 dist/ 已排除於 Git。

正式發布時需要從原本的 Sites 專案取得原始碼，保留其 .openai/hosting.json 的 project_id、d1 設定 DB、r2 設定 BUCKET，更新共用 web、cloud、drizzle 和 product_import_prompt.md。依照 Sites 發布流程建置並保留 dist/.openai/drizzle，公開目錄使用 Sites 的 PRICEBEE_LIBRARY 祕密變數，值為既有目錄的 owner 雜湊。只有相同驗證身分可以存取原始資料和寫入。其餘訪客只能取得公開商品欄位及仍被商品引用的照片。設定不存在時保留原有的登入與分戶模式。GitHub 推送本身不會觸發重新部署。

## 驗證範圍

已在正式站使用登入帳號開啟兩個分頁。變更卡片密度後另一頁讀到新設定，改回標準後第一頁自動更新。沒有在正式站加入示例商品。模擬測試另外涵蓋未登入、跨帳號隔離、商品預覽、圖片物件、ZIP 完整性、過期寫入與版本衝突。實體 iPhone、iPad 與正式儲存空間的照片上傳仍待實機確認。
