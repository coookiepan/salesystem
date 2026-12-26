# 測試說明

```bash
cd test
npm install   # 只需第一次（唯一依賴：jsdom）
npm test      # 全套，提交前必須全綠；CI 也跑同一套
```

不需要瀏覽器：測試用 **JSDOM 把整個 `index.html` 真實載入**，再直接呼叫全域函式驗證。
只 stub 外部邊界（`fetch`、`localStorage`、`appConfirm` 對話框），不 mock 內部實作。

## 各檔案職責

| 檔案 | 代號 | 驗什麼 |
|------|------|--------|
| `syntax-check.js` | — | 解析 inline `<script>`、內嵌 `APPS_SCRIPT_CODE` 後端、`sw.js`，擋語法錯誤（最快的守門，放第一個） |
| `xss-guard.test.js` | M1/M5 | 掃描未經 `escHtml` 直出 HTML 的使用者欄位（`${c.name}` 這類腳印）；localStorage 配額滿的提示 |
| `gas-getall.test.js` | C4/H1 | 後端逐列容錯：clients 分頁某列 JSON 壞掉要跳過該列並回報列號，不能整批失敗 |
| `outbox.test.js` | C2 | 待推送佇列：斷網入列→持久化→重開 App 自動補送→佇列清空；待推送時拉取要被擋下 |
| `sync.test.js` | M2/M3 | 增量同步合併（upsert／雲端刪除偵測／髒資料退回整碗）；衝突流程兩條路（force 覆蓋／採雲端） |
| `errlog.test.js` | L1 | 診斷紀錄：logErr 持久化、上限 50 筆、未捕捉錯誤自動入錄 |
| `validate.test.js` | L2 | 客戶欄位輕量檢查（統編 8 碼、電話異常字元、空名稱警告） |
| `todo-parse.test.js` | T1 | 待辦自然語言解析 29 案例：日期規則（含跨年／跨月進位、同曜日）、p1–p3 邊界、token 剝除、#客戶比對、一般待辦落點 |
| `a11y.test.js` | L4 | 無障礙底線：`lang`、viewport、img alt、icon-only 按鈕要有標籤、裝飾 SVG aria-hidden |
| `pwa.test.js` | H2 | Service Worker 行為：預快取、離線退回外殼、HTML 網路優先、POST 不攔、Leaflet CDN 快取優先；`start_url`＝index.html、預快取清單的檔案都存在、底部導覽三格 |
| `client-views.test.js` | Z3 | 客戶列表視圖：試用分組排序、待轉交、排序誠實化、五階段換算與藥丸數量、補資料提示條；記錄拜訪的判斷（評價必填、沒需求→擱置＋喚醒日、已報價→一週追蹤、擱置到期喚醒） |
| `sitemap.test.js` | S1/S2 | 工地地圖：語法（含 GAS_CODE）、登記/60m 重複/離線佇列/LWW/tombstone/XSS、📇 建檔交接端對端（工地→主系統、冪等） |
| `map-place.test.js` | P1 | 主系統工地地圖模式：FAB→GPS 抓點→拖圖釘→建檔表單→manual 座標入庫；取消路徑與暫存座標不外洩；地圖圖層（既有客戶／工地／新登記：上圖、略過、建成客戶） |
| `products.test.js` | P2 | 商品主檔單一化：migration v12 自癒、雲端整包覆蓋洗不掉、精靈商品庫＝主檔同一物件、基準不可刪只能停用、系列/規格/訂製年數、商品頁管庫存；訂製地墊試算（面積分級、制式 vs 自由尺寸、四週＝單價×2、不帶特製費、分類與命名、商品庫內排序、抄表遞增防呆、超限報錯、加入商品庫只多一筆） |
| `trials.test.js` | T2 | 每次試用一筆：migration v11 打包、migration v13 啟動跳補資料（缺評價／理由）、進行中／已回收語意（推進表只算未回收）、回收日 X 分級、各次回收待辦、新一次試用與 3 次提醒、回收結果四選一（已報價一週追蹤、有進行中試用不問、拒絕→擱置＋補理由與喚醒日）、轉交（成約＋10 天待辦、無法轉交必填理由、14 天確認循環、勾待辦＝已轉交）、表單本次試用、長官快照 |
| `field-ops.test.js` | F2 | 外勤：工地快拍（存 draft／待補提示條與篩選／補資料清旗標／調整位置）、定位追蹤（藍點更新、跟隨、拖地圖取消）、日報納入拒絕（動作「拒」、4W 空） |
| `contract-pricing.test.js` | C5 | 商品價格邏輯：`cmCatalogUnit`／`cmCatalogInfo`（主系統商品庫優先）／`cmItemCycle`、DOME 等 4W 商品不加倍、客戶卡帶入報價與合約精靈一致；合約精靈輸入單價不失焦 |
| `design-tokens.test.js` | D1 | 設計語彙「量尺」紅線：退役 token 不得殘留、兩頁（index／sitemap）不得寫死 UI 色（白名單＝文件輸出／logo／地圖圖磚分類色／getComputedStyle 退路）、淺＋深色模式所有文字/底色組合 ≥4.5:1、急迫度三級亮度分明、狀態＝點＋粗字、階段軌九格、量尺語意（沒有時鐘＝空軌，不編造） |
| `calendar.test.js` | G1 | Google 日曆同步：後端 `syncCalendar` 整份對齊（假的 CalendarApp：不重複、改日期、清過期、單筆失敗）、前端 `calendarItems`（評價前綴、逾期移今天、擱置不列、內容沒變不打後端、後端過舊不開啟）、待辦清單 P 旗標→評價→日期 |
| `board.test.js` | B1 | 待辦看板：今天＋四個工作天、舊待辦換算（plan／期限／類型）、回收任務試用一開始就有且不看階段、自動結算、未排排序、X 階梯、`placeTask`（排日期＋當天順序）、當日時間軸（三段、指定時間、釘住）、勾完成、排程面板、新增與編輯 |
| `deal.test.js` | R2 | 公司新規解約明細比對：解析（四類區分、表尾合計）、落差分類、照公司的既減（只終止勾選品項）與解約（全部終止＋轉擱置）、表單終止／復原、週報成約／既增／既減／解約列與上半部數字；資料全為自編 |
| `newbiz.test.js` | N1 | 新登記商家解析（`tools/newbiz/parse.js`）：經濟部營業項目清冊文字拆欄位、地址折行、未填資本額、行政區／樓層／業種／優先度、寫入列與防呆（`sanity`）；後端 `importNewbiz`／`getNewbiz`／`markNewbiz`（重跑不重複、不洗掉略過）；資料全為自編 |
| `leads.test.js` | L1–L5 | 新線索：後端 `getLeads`／`markLead`（補編號、日期格轉文字、處理過的列留著）；待辦頁清單（跳脫、只接受 http 連結）、建成客戶（待拜訪＋未排的「初訪」、同名不重複）、略過、離線佇列 |
| `fixes.test.js` | H3 | 2026-12 健檢修正：真後端＋真前端重現編輯表單衝突、上傳途中又改、回應遺失、全部推送衝突、晚上傳的增量拉取；成約客戶加試、試用成約、週報跨年、未來兩週規劃挑店 |
| `serve.test.js` | R1 | 公司試用表比對：用真的 SheetJS 寫出再讀回自編假報表驗證解析；只擷取未回收、配對（顧客編號／電話／名稱／搜尋）、四種落差、芳香機計價行差異視為一致、逐筆「照公司的」只動那一筆（重排第幾次、配件歸位）、建立／改配對；週報成約列 ÷1.05、試用列含稅 |
| `batch-quote.test.js` | Q1 | 批次報價單（主程式這一半）：挑店規則（試用未報價／報價類待辦；已報價、擱置、已完成不列）、出不了的原因、勾選數量、交給 `ContractMaker.saveQuotes` 的店與檔名、不改資料、失敗可重試 |
| `fusion.test.js` | F1 | 工地 ↔ 主系統：開啟就是待辦分頁／`#clients` 深連結、migration v15 清掉已移除功能的本機資料、segment 遷移/視角、自訂類別選項、主系統端轉為客戶＋回執信箱 |

## 寫新測試的慣例

- 沿用 `boot()` 樣板（見 `sync.test.js`）：假 `localStorage`＋`runScripts:'dangerously'` 載入全 App
- 對話框：覆寫 `w.appConfirm = async () => true/false`、`w.appAlert = m => {...}`（原生 `confirm/alert` 已棄用）
- 日期相關純函式請設計成可注入基準日（如 `parseQuickTodo(text, baseDate)`），避免測試隨日曆飄移
- 新檔案記得加進 `package.json` 的 `test` script 串鏈
