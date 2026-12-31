# 隔日沖模組工作記錄

依時間記錄每一步：做了什麼、誰做的、結果、commit。PROGRESS.md 記里程碑狀態，這裡記過程。
執行者代號：`ac` = 主對話（claude-ac，策略與資料）、`f6` = 協作對話（tw-daytrade-f6，頁面與回補）。

格式：`- 時間｜執行者｜內容｜結果｜commit`

## 2026-12-13

- 23:35｜ac｜讀 PLAN，檢查 repo（main、乾淨、npm test／build 通過）｜—｜—
- 23:40｜ac｜M0：本機抓富邦 zgb0／ZGB／ZGK_F、日期參數 e/f、5 個分點代號（對照 zbrokerjs.djjs）｜全部可用，可回補到 2025 年｜—
- 23:45｜ac｜M0：測夜盤（期交所 OpenAPI 可用）、費半（FinMind 可用，Yahoo 429、Stooq 有 JS 驗證）｜克拉克決定兩者都不用｜—
- 23:50｜ac｜M0：富邦解析器、探測端點、佔位頁 /nextday、fixtures、測試｜npm test／build 通過｜a17e081
- 23:55｜ac｜PLAN：取消夜盤與費半；記錄「每步先確認、同步改計畫書」規則｜—｜9af60a1、0584bab

## 2026-12-14

- 00:05｜ac｜PLAN：Netlify 免費方案 → 排程函式＋本機回補｜克拉克確認｜741758c
- 00:10｜ac｜升級全域 netlify-cli 15.10.0 → 27.29.0（舊版在 Node 26 當掉）｜克拉克同意｜—
- 00:15｜ac｜M0：draft deploy `nextday-m0`，雲端呼叫探測端點｜5 個分點、歷史日期、/nextday 都通過｜9883752、2dfe456
- 00:20｜ac｜PLAN：大盤濾網改用 T 日收盤資料（方案 B）；新增大盤區塊、依類股分組｜克拉克選 B｜cdead1e
- 00:25｜ac｜M1：實測證交所／櫃買可指定日期端點（行情、法人、資券、處置、公司清單、FMTQIK）｜全部可用｜—
- 00:40｜ac｜M1：解析器、collect、store、排程 nextday-collect、nextday-data、回補腳本；刪除探測端點｜21 項測試通過、build 通過｜dcab896
- 00:45｜ac｜M1：dry-run 12/10、12/11 完整，各約 8 秒；休市日 0.1 秒結束｜—｜—
- 00:50｜ac｜M1：draft deploy `nextday-m1`，函式打包正常｜—｜—
- 01:10｜ac｜M1：回補 12/07–12/11 到正式 `nextday` store｜5 天完整，每天本機約 80 秒｜—
- 01:15｜ac｜M1：抽查 12 筆（分點 8、資券 4）對照富邦 zco／zcn｜12/12 一致｜0ce722d
- 01:20｜ac｜merge feature/nextday → main（本機，待克拉克 push）｜main 上 npm test／build 通過｜114e191
- 01:25｜ac｜聯繫協作對話 f6，請它讀計畫；f6 回報 10 項 M2 風險｜—｜—
- 01:35｜ac｜查證：S1 候選池每天 2–10 檔；ZGK_F 無日期參數；證交所／櫃買當沖統計可查歷史（含可當沖名單、暫停先賣後買註記）｜—｜—
- 01:45｜ac｜PLAN v0.3：只做當沖、新增當沖風險 R、處置看 T+1、M2 各項決定｜克拉克確認｜b0f4cec
- 01:50｜ac｜新增 WORKLOG.md、SIGNAL_SCHEMA.md｜—｜d6e2e8f
- 01:55｜ac｜分工環境：f6 在主目錄 `feature/nextday-ui`；ac 在 worktree `../tw-daytrade-strategy` 的 `feature/nextday`｜—｜—
- 02:00｜ac｜PLAN：新增 M5 系統使用文件（教學）、工作記錄規則｜克拉克要求｜8ce7d18
- 02:05｜ac｜派任務 A（/nextday 清單頁）給 f6｜f6 畫面規劃經克拉克確認後開工｜—
- 02:10｜ac｜M2 收集：新增上市／上櫃當沖統計（可當沖名單、暫停先賣後買）、注意股、主力買賣超一日排行（只在當天收）｜26 項測試通過｜6b14811
- 02:20｜ac｜效能：寫入改平行；櫃買行情 part 只存 4 碼股票（原含上萬筆權證，讀回需 34 秒）；本次抓的 part 不再讀回｜本機回補一天 76 秒 → 19 秒｜6b14811
- 02:25｜ac｜重抓 12/11 寫入正式 store（含新來源）｜完整｜—
- 02:30｜ac｜回覆 f6：索引加 `signals` 欄位、nextday-data 加 `type=config`／`type=signals`；索引改為合併寫入｜—｜6b14811
- 02:40｜ac｜M2 參數寫入 config（版本 2026-12-14.2）｜—｜7ddaf22
- 02:50｜ac｜M2 策略純函式：大盤、回吐率、壓力、承接、風險、候選池、標籤、部位、排序｜—｜7ddaf22
- 03:00｜ac｜score.mjs、nextday-score 排程（18:45／22:45）、本機 nextday:score｜—｜7ddaf22
- 03:05｜ac｜dry-run 正式 store 5 天：12/08、12/10 各 2 檔 S1；12/11 偏空無做多｜—｜—
- 03:10｜ac｜修正：回吐率只用普通股；只有金額時估算張數；主力排行缺值不觸發資料不足｜—｜7ddaf22
- 03:15｜ac｜回覆 f6 三點格式問題；SIGNAL_SCHEMA 補 M2 實作欄位｜—｜7ddaf22
- 03:25｜ac｜策略測試 14 項（共 40 項通過），npm test／build 通過｜—｜7ddaf22

> 以下 f6 的時間是它自己記錄的時間，與 ac 的時間不同步。

- 00:38｜f6｜任務 A：`feature/nextday-ui` fast-forward 到 8ce7d18；讀 PLAN v0.3、SIGNAL_SCHEMA；清單頁版面與元件規劃｜克拉克確認｜—
- 00:40｜f6｜傳給 ac 兩個 schema 問題：沒有 signals 的日期怎麼顯示、參數頁沒有讀取 config 的端點｜ac 同意 404＝此日尚無訊號；加 `type=config`｜—
- 00:55｜f6｜`feature/nextday-ui` fast-forward 到 6b14811（ac 的收集改版）｜—｜—
- 00:44｜f6｜任務 A：/nextday 清單頁（大盤區塊、S1／S2／其他分頁、因子明細與分點回吐率、依類股分組、日期選擇、唯讀參數頁、端點失敗改用範例資料）；排序／分組／格式化／日期純函式放 src/nextday/lib；範例資料照 SIGNAL_SCHEMA｜ui-* 測試加入後 nextday 共 50 項通過；npm test、npm run build 通過；本機 1200px 與 390px 截圖檢查無 JS 錯誤｜56258dc
- 00:44｜f6｜任務 B（60 日回補）：克拉克指示先不跑｜未執行｜—
- 00:45｜f6｜範例資料依 ac 回覆調整：單一方向因子改為省略（做多無 shortSqueeze、放空無 marketBearish）；測試加上 NONE→none、做多＋偏空→none、NONE 的 entry 為 null｜nextday 50 項通過；npm test、build 通過｜e7a3533
- 03:35｜ac｜merge feature/nextday-ui → feature/nextday（WORKLOG 衝突手動合併）｜nextday 64 項、npm test／build 通過｜c63fd1a
- 03:40｜ac｜克拉克同意回補 30 日 → 派給 f6：回補 10/30–12/11，再重建 11/03–12/11 歷史訊號｜—｜—
- 03:45｜ac｜draft deploy `nextday-m2`：/nextday 200、type=config 正常、signals 尚未產生回 404、nextday-score 為排程函式（403）、首頁正常｜—｜3dcd3e0
- 03:55｜ac｜克拉克選 A：回吐率缺值用 zco0 補值；PLAN §3.2、§6 同步｜—｜11274bb
- 04:00｜ac｜實測 zco0 用 D／E 參數可指定區間（9/1–12/11 可查），一頁涵蓋一組（分點、個股）整段期間｜—｜—
- 04:10｜ac｜gapfill.mjs、nextday-gapfill 排程（22:15，每次 ≤30 頁）、本機 nextday:gapfill；回吐率改用補值｜nextday 69 項、npm test／build 通過｜11274bb
- 04:15｜ac｜通知 f6：回補完先不要重建訊號，等 gapfill 完成｜—｜—
- 00:51｜f6｜fast-forward 到 c63fd1a；清單頁接上 M2 新欄位：excluded（放「其他」分頁下，列排除原因）、factor.note（因子下方小字）、historical 標籤、filledAt 補算時間、market.reasons、sectors.stocks（類股強弱改為產業平均、有候選股的標亮）、entry.skipIfOpenAbovePct／limitUpPrice；範例資料與測試同步｜克拉克確認畫面；nextday 65 項通過；npm test、build 通過｜6b4f064
- 04:20｜ac｜merge feature/nextday-ui（6b4f064）→ feature/nextday｜nextday 70 項、npm test／build 通過｜05b9034
- 04:30｜ac｜回吐率歷史補值 `nextday:gapfill --to 2026-12-11`：645 頁、補 1,220 筆、1 頁逾時（重跑補上）｜—｜—
- 04:40｜ac｜重建歷史訊號 11/03–11/12 完成，之後網路逾時中斷；腳本加每日重試，11/13 起背景續跑｜S2 至今 0 筆｜e3fe41c
- 04:45｜ac｜M3 計畫（保守近似、成本 0.435%、對照組、分組報表）克拉克確認；PLAN §4、SIGNAL_SCHEMA M3 節、config 2026-12-14.4｜—｜f7be8f0
- 04:50｜ac｜派任務 C（報表頁、單日結果、分點管理頁）給 f6｜—｜—
- 05:05｜ac｜outcome.mjs、nextday-outcome 排程（18:50）、本機 nextday:outcome、nextday-data 加 outcomes／report／branchstats｜測試抓到成本被捨入成 0.43%，已修正；nextday 80 項、npm test／build 通過｜e3fe41c
- 01:07｜f6｜任務 B：`npm run nextday:backfill -- --from 2026-10-30 --to 2026-12-11` 寫入正式 `nextday` store（克拉克確認）｜31 個交易日全部完整、0 休市、0 不完整；普通股 1,979–1,986 檔、分點列 678–738 列；每天 14–45 秒，總耗時 17 分 28 秒；依 ac 調整，未跑 nextday:score｜aa8c06f
- 01:27｜f6｜任務 C：merge feature/nextday（f7be8f0，非 fast-forward，WORKLOG 衝突保留 ac 版本並補回 aa8c06f 那一行）；讀 PLAN §4、SIGNAL_SCHEMA M3｜—｜42b1707
- 01:27｜f6｜任務 C 畫面規劃：報表、分點兩個新分頁，清單卡片加 T+1 結果｜克拉克確認，並要求非老手也能看懂（白話結論句、10 萬元換算、名詞解釋）｜—
- 01:31｜f6｜任務 C：頁面改為上方四個分頁（每日清單／驗證報表／觀察分點／參數）；驗證報表（分組×範圍、白話結論句、10 萬元換算、樣本不足標示、保守近似警示、最近結果）；清單卡片加隔天結果徽章與明細；觀察分點頁；名詞解釋；M3 範例資料；真實訊號配上結果讀取失敗時不改用範例｜nextday 82 項通過；1200px／390px 截圖無 JS 錯誤（手機改格子排版避免橫向捲動）｜（本次）
- 05:20｜ac｜merge f6 任務 C（4288dce：報表頁、單日結果、觀察分點頁）｜無衝突｜—
- 05:25｜ac｜歷史訊號重建完成（11/03–12/11）；nextday:outcome 第一版報表：S1 進場 83、勝率 37.4%、期望值 −0.38%；對照組 293、33.8%、−0.67%｜—｜—
- 05:30｜ac｜分析：5 個分點回吐率中位數皆 0 → 壓力最高 65、S2 為 0 筆；試算只用大漲大買樣本：凱基-台北 0.53、土城永寧 0.41、美林 0.28、摩根 0.24｜—｜—
- 05:35｜ac｜克拉克決定：回吐率只用大漲大買樣本＋平均、門檻 10；觀察分點先不動。PLAN §3.2、config 2026-12-14.5｜—｜8f2a39e
- 05:45｜ac｜replay 改用 isReplaySample＋平均；gapfill 同條件；collect 在分點列寫入 changePct；一次性腳本補舊資料（31 天）｜nextday 92 項、npm test／build 通過｜8f2a39e
- 05:50｜ac｜背景：gapfill → 重建訊號 → 重算結果與報表｜進行中｜—
- 01:40｜f6｜正式資料畫面檢查（本機唯讀：用 netlify CLI token 執行真正的 nextday-data handler 餵給頁面，只讀不寫）：每日清單、驗證報表、對照組、觀察分點、參數，1200px／390px｜8 種端點請求全部 200，12/11 outcomes 404 正確；無 JS 錯誤、無「範例資料」｜—
- 01:40｜f6｜依正式資料修畫面：分點說明改為「通常（中間值）」、樣本不足時說明是預設值；大盤區塊資料備註依項目合併並收合；最近結果預設 10 筆；沒進場的組「全部加總」顯示「—」｜nextday 93 項通過；npm test、build 通過｜（本次）
- 01:41｜f6｜draft deploy `nextday-ui-check`（0af1cfa，克拉克同意，非 --prod）：7 種 nextday-data 請求 200（12/11 outcomes 404 正確），各約 0.5–1.5 秒；/nextday、首頁 200；頁面讀正式資料無 JS 錯誤、無範例資料｜通過｜—
- 01:43｜f6｜merge feature/nextday（307eb46：回吐率改大漲樣本＋平均、歷史重建取消時限）；分點說明與欄位名稱依 config pressure.replay.aggregate 顯示「平均」或「中間值」（預設平均）；範例資料與格式測試補 replay.mean、supplemented｜nextday 93 項通過；npm test、build 通過｜（本次）
- 06:00｜ac｜f6 用正式資料檢查畫面通過（本機唯讀＋draft `nextday-ui-check`）｜—｜—
- 06:05｜ac｜修正：歷史重建不套用 22 秒時限（集中度原本常因超時缺值）；停掉背景重建、重跑｜—｜307eb46
- 06:10｜ac｜抽查 12/03 S1 異常多：12/03 大盤 +1.92%、上漲 89%，12/04 −2.57%；S1 進場 17 檔全停損、對照組 30 檔 22 檔停損 → 資料正確，屬大盤反轉｜—｜—
- 06:15｜ac｜merge f6 b5ecd3a（回吐率文字依 aggregate）；SIGNAL_SCHEMA replay 補欄位｜無衝突｜e24f4ff、3e9ff7b
- 06:20｜ac｜背景重建訊號＋結果＋報表進行中；克拉克休息，回報進度｜—｜e4529a9
- 06:45｜ac｜新回吐率定義重建完成。回吐率：凱基-台北 0.53（118 筆）、土城永寧 0.39（23）、美林 0.28（161）、摩根 0.24（175）、凱基-松山樣本不足（3）。壓力中位 38.5、P90 54.9、最大 71.2，≥70 只有 2 筆（承接也高 → 多空拉鋸），S2 仍 0 筆｜—｜—
- 06:45｜ac｜新報表：S1 進場 87、勝率 32.2%、平均 −0.59%；對照組 293、33.8%、−0.67%；風險高 11 筆全虧（−3.07%）；大盤偏多 +0.02%、中性 −0.80%、偏空 −1.29%｜樣本不足｜—
- 06:50｜ac｜通知 f6 用正式資料再截圖確認｜—｜（本次）
- 02:00｜f6｜新回吐率定義重建後的正式資料檢查：本機唯讀（4e5177c 程式，1200px／390px）＋讀取既有 draft `nextday-ui-check` 端點（未重新部署）｜本機 8 種請求 200、12/11 outcomes 404 正確、無 JS 錯誤、無範例資料；分點頁顯示「平均」；12/10 資料備註已無集中度逾時。draft 的 type=config 仍是部署時打包的 2026-12-14.4（無 aggregate），屬預期｜—
- 07:30｜ac｜克拉克回來決定 4 項：S1 規則不改、報表分開算「建議要做」；S2 門檻降 60 試行；不加大漲日濾網；改完即 merge。決定前先用現有資料分析（S1 部位≠不做 68 筆 −0.22%、不做 19 筆 −1.91%；放空 ≥60 回測 5 筆 +1.61%；大漲 ≥2% 且上漲比 ≥70% 隔天 S1 28 筆 +1.22%）｜—｜—
- 07:40｜ac｜labels.s2PressureMin=60（S1 分界仍 70）、S2 60–69 標「試行門檻」；報表加 position 分組與 S1_ACTIONABLE；config 2026-12-14.6；PLAN／SCHEMA 同步｜test:nextday 93 通過；背景重建歷史訊號與結果｜（本次）
- 07:55｜ac｜M5 使用教學初稿 USER_GUIDE.md（使用者篇＋維運篇、名詞表）；截圖待 f6 UI 更新後補｜大盤狀態定義對照 market.mjs 校正｜（本次）
- 22:00｜f6｜merge feature/nextday fa75adc；報表預設分頁改「建議要做的做多 vs 對照組」（S1_ACTIONABLE 在前、全部 S1 列為參考）；新增「依部位建議」分頁（全倉／半倉／不做）；「試行門檻」旗標加白話說明；參數頁顯示 labels 與試行區間；glossary 新增建議要做的做多／部位建議／試行門檻，停損改為「碰到當日低點（放空看高點）；報表只用 3% 計算」；範例資料補一檔試行門檻 S2｜npm test 97 通過、build 通過｜a0aa0b6、（本次）
- 22:15｜ac｜歷史訊號與結果重建完成（.6）：S1_ACTIONABLE 68 筆 −0.22%、CONTROL −0.67%、S2 3 筆 0 進場；merge feature/nextday-ui（1209670）→ main 976d823，克拉克要求 push，已 push main 與 feature/nextday；正式部署 ready、config .6｜97 測試、build 通過｜1209670、976d823
- 22:20｜f6｜快轉到 feature/nextday 1209670；用本機唯讀讀正式 Blobs（report 已是 2026-12-14.6）截 USER_GUIDE 圖 6 張到 docs/nextday/img/（寬 1000px；list 用 11/30、裁到 1800px 高；card 選有進場且賺錢的卡片）｜請求全 200（12/11 outcomes 404 屬預期）、無 JS 錯誤、無範例資料｜（本次）
- 22:25｜ac｜merge f6 截圖 4a14e45；教學插入 6 張圖、部位說明補白話；誤判報表摘要句漏負號（實為「平均每次賠 0.22%」，f6 指正），f6 順帶補「最慘一次」非負數的寫法，並統一部位用詞（全倉／半倉／不做）、重拍 3 張｜—｜b99e8ba、（本次）
- 22:45｜f6｜快轉到 b99e8ba。報表摘要句原本已寫「平均每次賠／賺／打平」（並非負號遺失）；補上「最慘一次」非負時的寫法（也賺／打平，原本整句省略），加正、負、0 測試。卡片部位用詞改成全倉／半倉／不做。重拍 card、list、report（report 內容沒變，產出的檔案完全相同）｜npm test 98 通過、build 通過｜（本次）
- 22:50｜ac｜第一次正式排程（12/14）：collect 22:30 完整（20 來源全 ok，1,984 檔、分點 733 筆，status runs=2：14:30:55 一批、14:31:26 櫃買一批，待看 Netlify log 確認是否同次執行）；score 22:45 產出 12/15 清單 2 檔（S1 2、S2 0），config .6｜正常｜—
- 23:10｜ac｜M4 開工（克拉克確認：S4 20 日在 22:45 才抓、出場條件當轉弱、重建歷史並加報表）。新增 strategies/trend.mjs（S3／S4／S5a／S5b 偏多與轉弱）、lite.json 精簡行情、zco20 快取、ref/trend-returns.json 與報表 trend；config 2026-12-15.1；PLAN §3.6／SCHEMA M4 同步｜test:nextday 109 通過、build 通過；背景重建 11/03–12/11｜（本次）
- 23:20｜f6｜M4 UI（快轉到 b2922b4）：
  - 卡片顯示 trendTags 小標籤（虛線、淡色，偏多寫「短中期／短期偏多參考：名稱」、轉弱寫「轉弱：名稱」），滑鼠移上去看原因、附註、期間；展開後列出白話條件、原因、附註，並寫明「只供參考，不是當沖訊號」。
  - 報表新增「趨勢參考」分頁（report.trend）：偏多、轉弱分開列，顯示 5／10／20 日的平均與中位數（n），n=0 寫「尚未到期」，並註明收盤對收盤、未扣成本、不算勝率。
  - glossary 新增 6 個詞；參數頁把 config.trend 寫成白話條件。
  - 範例資料加 trendTags、report.trend、MOCK_CONFIG.trend；新增 test/nextday/ui-trend.test.mjs。
  - 驗證：npm test 117 通過、build 通過，範例資料畫面檢查無 JS 錯誤。｜（本次）
- 23:35｜f6｜參數頁 S5b 轉弱改讀 trend.s5b.noNewLowDays：「收盤跌破標籤日前 N 日的最低點」（ac 確認 s5bExit 用此欄位），加測試｜npm test 通過、build 通過｜（本次）
- 00:10｜f6｜版面放寬（克拉克反映太擠）：
  - 卡片：結論放大成部位色塊＋標籤；承接、壓力、風險改為三個並排數字塊（手機維持一排，風險塊加低／中／高）；量、主要風險、標記一行小字；趨勢標籤單獨一行；隔天結果和富邦連結同一行。卡片內距和卡片間距加大。
  - 展開：各段加小標題並留白。因子表在手機改成兩行（因子｜得分，下一行數值），不必左右滑；分點表列高加大，手機可以左右滑。
  - 大盤類股改成可換行的格子，預設只列有候選股的類股，其餘收在「顯示全部類股」。
  - 報表、分點、趨勢頁：數字改成數字塊並放大，間距加大。
  - 新增 src/nextday/nextday.css（只在 nextday 頁載入）：次要文字顏色調亮成 #a7acbf，行距 1.6。
  - 驗證：用正式資料在 390／1280px 截圖，分數塊同一排、沒有水平捲動、最小字級 12px、無 JS 錯誤；npm test 117 通過、build 通過。｜aa93c1e
- 23:20｜ac｜文件跟進 M4：USER_GUIDE 4.6 標籤說明、報表趨勢分頁、名詞（趨勢參考標籤／轉弱／券資比）、維運（lite、trend-returns、config trend）；PROGRESS M4 段；README 加隔日沖模組指引｜—｜f7c26b6、（本次）
- 23:10｜ac｜克拉克反映畫面太擠；確認改版：結論先行＋分數數字塊、手機與電腦都要顧。交給 f6 實作，PLAN §6 畫面同步｜—｜（本次）
- 23:30｜ac｜M4 重建完成：標籤 32 筆（籌碼沉澱 24、籌碼集中 6、投信認養 1、轉弱 2）；精材 20 日 −43.64% 查證為連續跌停的真實資料。克拉克要求改用流行框架 → 選 PrimeVue、換完再一起上線；交給 f6，PLAN 同步｜—｜（本次）
- 23:45｜ac｜PrimeVue 版（f6 5b6236d）畫面確認可；共用 chunk 讓首頁多載 4.6 kB → 改成兩次建置（vite build && vite build --mode nextday），兩頁不共用 chunk，首頁 main.js 135.6 kB（gzip 47.9）＝原本 main＋base 合計，不再受 nextday 依賴影響；請 f6 把 PrimeVue 改逐元件引入、壓 nextday bundle｜build 通過｜（本次）
- 00:50｜f6｜隔日沖頁改用 PrimeVue（克拉克同意安裝依賴；版本照 ac 指定用 v4）：
  - 依賴：primevue 4.5.5 與 @primeuix/themes 2.0.3，用 --save-exact 釘死。4.x 最新版 2026-04-08 發布；themes 2.x 是 v4 對應版。連同間接依賴共 7 個套件，都發布超過兩週。
  - 隔離：只在 src/nextday/main.js 註冊 PrimeVue 和 Tooltip。nextday.html 的 <html class="nd-dark"> 固定深色，並最先宣告 CSS layer 順序（theme, base, primevue, components, utilities），讓 Tailwind 排版 class 能蓋過元件預設。
  - 主題：src/nextday/theme.js 用 definePreset(Aura)，primary 是金色色階、深色 surface 是原墨黑色階，DataTable 儲存格內距縮小。nextday.css 刪掉重複的灰色覆寫，改成把 Tailwind 色彩 token 指到 PrimeVue token。
  - 元件：頁面與報表分組改 Tabs；策略分頁與資料來源改 SelectButton；訊號日改 Select；卡片與各區塊改 Card；部位、旗標、結果改 Tag（tooltip 用 v-tooltip）；因子表（手機收起數值欄）、分點、報表、趨勢、最近結果、排除清單改 DataTable；名詞解釋與完整設定改 Accordion；提示改 Message。
  - 驗證：npm test 117 通過、build 通過；用正式資料截 390／1280px，分數塊同一排、無水平捲動、最小字級 12px、無 JS 錯誤。
  - bundle：nextday.js 從 67.81 kB（gzip 26.52）變成 779.42 kB（gzip 172.50）；main.js 69.16 kB 不變。但兩個入口共用的 base-*.js（Vue runtime）從 67.15 kB 變成 78.46 kB（gzip +4.58 kB），main 頁也會載入，要改 vite.config 才能隔開，已回報 ac。｜（本次）
- 01:20｜f6｜nextday 打包大小調查：
  - 查證：元件原本就是各自路徑 import、在 .vue 內區域註冊，main.js 只註冊 config 和 Tooltip，沒有整包 import。
  - 原因 1：Aura preset 會帶全部元件的 token（未壓縮 108 kB）。改成 aura/base 加上實際用到的 12 個元件 token，降到 41 kB；截圖和修改前逐像素相同。
  - 原因 2（主因）：DataTable 會固定打包 paginator、inputnumber、virtualscroller、篩選等。用 esbuild 比對，DataTable＋Column 約占 gzip 64 kB。
  - 結果：nextday.js 從 gzip 172.50 降到 164.76 kB。若把 DataTable 換成用 PrimeVue token 樣式的輕量表格，估計約 101 kB；等 ac 決定。｜（本次）
- 23:55｜ac｜等畫面期間：① 量測 31 日 lite 讀取 3.2 秒（本機）、10 日 signals 1.0 秒，計分仍在預算內；② 12/14 收集 runs=2：上市來源 14:30:55、上櫃 14:31:26，推測第一次執行接近 30 秒上限（上櫃被時限跳過）後 Netlify 再叫一次，只補抓未完成來源，資料完整；建議 collect.budgetMs 22000→18000，待克拉克確認；③ 先 merge f6 fd0bca1（衝突僅 WORKLOG）｜test 117 通過、build 通過（首頁 gzip 47.9 kB 不變；nextday 自帶 Vue 後 194 kB）｜（本次）
- 01:50｜f6｜選項 C（ac 決定）：
  - 改動：新增 SimpleTable.vue，取代 6 個 DataTable，樣式用 PrimeVue token，寫在 nextday.css 的 components 層。手機上可以左右滑，因子表在手機上維持兩行。訊號日改用原生 <select>，樣式用表單 token。preset 拿掉 datatable、select 的 token。390／1280px 截圖和 DataTable 版外觀幾乎相同。｜c22fec0
  - 大小：merge feature/nextday（4b7e28c 改成兩次建置）後，nextday.js 是 gzip 111.43 kB（ac 量的前一版是 194 kB）。npm test 117 通過、build 通過。
  - 教學圖：用正式資料重拍 7 張到 docs/nextday/img/（寬 1000px）。
    - list：11/30，裁到 1800px 高。
    - card：12/08 2395 研華，S1、投信認養，隔天進場賺 0.31%。
    - other：11/26，因為 11/30 沒有排除清單，11/26 有其他 17 檔和排除 1 檔。
    - report、trend、branches、params。
    - 唯一非 200 的請求是 12/14 outcomes 404（尚未到期）；無 JS 錯誤、無範例資料。｜（本次）
- 00:05｜ac｜merge f6 c22fec0／f29c5c0（輕量表格、原生 select、7 張教學圖）；nextday gzip 111 kB、首頁不變｜test 117、build 通過｜（本次）
- 00:20｜ac｜克拉克要 21:00 前看到完整清單、只補算不完整的：收集加 18:38（retry 函式）、19:30、20:30，budget 22→18 秒；計分加 20:45；fill 模式改為「新候選標補算＋資料不足的重算標更新」，齊全的不動；config 2026-12-15.2；PLAN §4／§6、SCHEMA、USER_GUIDE 同步｜test 118 通過、build 通過｜（本次）
- 02:20｜f6｜20:45 更新的 UI（從本機 feature/nextday ccd8a55 快轉）：
  - FlagList 和 glossary 新增「更新」（18:45 時資料不足，20:45 補齊資料後重算過，以最新內容為準），用 info 色。「補算」的說明改成「18:45 之後才出現的候選股（20:45 或 22:45 加入）」。
  - 卡片有 updatedAt 時，在旗標旁顯示「更新 HH:MM」（台北時間，新增 fmtTaipeiClock），同時隱藏重複的「更新」旗標。清單頂部的「補算 HH:MM」不變。
  - src/nextday 原本就沒有「22:45 補算」的文案，第 3 點無需修改。
  - 範例資料的 4919 加上 updatedAt 和「更新」，並補測試。
  - 驗證：npm test 120 通過、build 通過（nextday.js gzip 111.76 kB）；範例資料卡片顯示「更新 20:45」，無 JS 錯誤。｜（本次）
- 00:40｜ac｜push main 330feb2（21:00 完整清單排程，config .2 已上線）與 884ddb3（f6 a814640「更新」旗標 UI）；Netlify 正式部署 ready｜—｜330feb2、884ddb3
- 00:50｜ac｜克拉克覺得風格差不多（原因：PrimeVue preset 沿用墨黑＋金色）；決定改成跟隨系統深淺色、Aura 原生配色；交給 f6，PLAN 同步｜—｜（本次）
- 02:50｜f6｜跟隨系統深淺色，用 Aura 原生配色（克拉克決定）：
  - 主題：theme.js 不再覆寫 surface 與金色；primary 用藍色，因為 Aura 預設的 emerald 是綠色，台股語意裡綠色代表跌。darkModeSelector 改成 'system'；nextday.html 拿掉 nd-dark。
  - nextday.css：color-scheme 設成 light dark。Tailwind 色彩 token 依深淺色分別對應：頁面底色淺色用 surface.50、深色用 surface.950。gold 這個 class 在這頁代表警示色（淺色 amber-700、深色 amber-400）。surge、ebb、crest 在淺色模式用較深的紅、綠、青（#c81e1e、#047857、#0e7490）。原生 select 和 SimpleTable 跟著切換，表頭不換行。
  - 顏色改法：部位改成全倉 success、半倉 warn、不做 secondary。富邦連結、候選類股、報表樣本足夠列的標線、分點回吐率長條改用 primary。
  - 驗證：用正式資料截 390／1280px，深淺色各一組（list、card、report），無 JS 錯誤；npm test 120 通過、build 通過（nextday.js gzip 約 111.7 kB）。｜（本次）
- 01:05｜ac｜克拉克要直接上線確認：merge f6 b62eff9（跟隨系統深淺色、Aura 原生、primary 藍）→ push main 7f36239，部署 ready｜test 120、build 通過｜7f36239
- 01:10｜ac｜克拉克指出清單看不出跟分點的關係；決定兩項都做、先做觀察分點頁（每分點當天大買大賣前 10）再做卡片分點行；交給 f6，PLAN §6 同步｜—｜（本次）
- 01:15｜ac｜克拉克反映文字全白難讀：排入顏色與圖示（PrimeIcons），全倉改藍；交給 f6，PLAN 同步｜—｜（本次）
- 01:25｜ac｜克拉克要排除千金股：pool.maxClose=1000（T 日收盤 ≥1000 排除並列入排除清單，對照組同樣排除）；config 2026-12-16.1；PLAN §3.1、USER_GUIDE 同步；需重建歷史訊號與報表｜test:nextday 120 通過｜（本次）
- 03:30｜f6｜觀察分點頁改版（克拉克要求看得出清單和分點的關係；照 ac 調整的順序，先做這頁）：
  - 訊號日選單由每日清單和觀察分點共用，日期清單和預設日相同。
  - 讀 nextday-data?type=branches&date=，每個分點一張 Card：標題是分點名、回吐率、樣本數（來自 branchstats）；內分「大買」「大賣」兩欄，各列前 10 名。有金額的依金額排，只有張數的排在後面。每列顯示代號、名稱、淨額、當天漲跌（紅漲綠跌）。手機上兩欄改成上下排。
  - 當天也在清單裡的股票加 Tag（S1 做多／S2 放空／其他），點了切回每日清單的對應分頁、捲到那張卡片並短暫框出。卡片加了 id。
  - 原本的回吐率統計移到頁面下方。
  - 新增 lib/branches.js、mock/branches.js、loadBranchDay、test/nextday/ui-branches.test.mjs。
  - 驗證：用正式資料（12/08）截 390／1280px、深淺色；點 2395 的 Tag 會跳到卡片，卡片頂端位置 16px、取得焦點。npm test 126 通過、build 通過（nextday.js gzip 113.96 kB）。｜（本次）
- 03:50｜f6｜卡片加分點一行（在量／主要風險上面）：
  - 格式是「分點：摩根大通 買 1.07 億 · 凱基-台北 買 5,624 萬 · 美林 買 2,176 萬 等 N 家」，資料來自 signal.branches。依淨買金額排，只有張數的排後面並寫張數，最多 3 家。
  - 只有放空（S2）訊號列出賣超的分點，寫「賣」。買紅、賣綠。
  - 每個分點不跨行斷開。
  - 驗證：補 branchSummary 測試；用正式資料 12/08 截 390／1280px 深淺色。npm test 127 通過、build 通過。｜（本次）
- 04:30｜f6｜清單加顏色與圖示（克拉克反映字都是白色、不好讀）：
  - 依賴：克拉克先同意安裝 primeicons 8.0.2，但裝好後發現 8.x 改成 PrimeTek 的 PrimeUI 授權（小型組織才免費、需要 license key），已向克拉克回報，改用 7.0.0（MIT，2024-03-29，無依賴，--save-exact）。只在 nextday 入口 import primeicons.css。
  - 大小：nextday.css 從 gzip 6.36 kB 變成 9.34 kB（+2.98），nextday.js 從 114.33 kB 變成 115.19 kB（+0.86）；字型新瀏覽器只下載 woff2（35 kB），其他格式只是一起輸出。
  - 圖示與顏色：
    - 策略：分頁和卡片標籤加 ↑（S1）、↓（S2）。
    - 部位：全倉 info＋勾、半倉 warn＋實心圓、不做 secondary＋禁止；全倉不再用綠色。
    - 分數塊：小標加盾牌、↘、三角形圖示；數字依設定檔門檻（labels.supportHigh、s2PressureMin、pressureHigh，風險看 riskLevel）上色，好藍、中黃、差紅。
    - 主要風險用警示色加驚嘆號；分點那一行加建築圖示，分點名用強調藍，買紅賣綠；量加長條圖示。
    - 隔天結果：賺 ✓、停損和賠 ✕、沒進場 －。
    - 進場條件：開盤區間、觸發、停損（紅）、出場各有圖示。
    - 大盤：偏多 ↗ 淡紅、中性 ↔ 灰、偏空 ↘ 淡綠。
  - 對比：淺色模式的 primary.500 在白底只有約 3.7:1，小字改用 --nd-accent（淺色 primary.700、深色 primary.400）。手機上策略分頁改成不換行。
  - 驗證：用正式資料截 390／1280px 深淺色，無 JS 錯誤；npm test 129 通過、build 通過。｜（本次）
- 08:10｜ac｜merge f6 b29853a（卡片分點行）＋a3562a9（primeicons 7.0.0 MIT、圖示與語意色）→ push main eebdadc，部署 ready｜test 129、build 通過；nextday js gzip 115 kB、css 9 kB；首頁不變｜eebdadc
- 08:20｜ac｜千金股排除後重建 11/03–12/11：S1_ACTIONABLE 52 筆 +0.37%（勝率 42.3%）、CONTROL 291 筆 −0.56%；USER_GUIDE 目前狀況、PROGRESS 更新｜樣本不足｜（本次）
- 00:20｜ac｜建立雲端自動檢查（trig_01EqWaEvJNPtCX7sPhWCH8ko）：週一至週五台北 21:05 讀正式站 API 檢查收集／清單（18:45、20:45）／前一日結果／報表，回報 ✅ 或 ⚠；結果在 claude.ai/code/routines｜首次執行 12/15 21:05｜（本次）
- 00:30｜ac｜克拉克發現觀察分點頁出現 00981A 等 ETF：branchDayCards 加 isCommonStock 只留普通股（排除 ETF、權證、91xx 存託憑證）；USER_GUIDE、PLAN 同步｜test 130 通過｜（本次）
- 00:55｜ac｜克拉克提出分點剩餘張數；先回測值不值得做：holdings.mjs（目標選取、庫存摘要、分批更新，尚未接排程）、scripts/nextday-holdings-eval.mjs、config holdings、config 2026-12-16.2；背景回測 11/17–12/11 約 1,900 頁｜test 通過｜（本次）
- 01:05｜ac｜剩餘張數回測完成（1,900 頁、1,888 樣本）：剩越多隔天反而越少賣、賣超越多反而繼續賣、對 T+1 股價相關係數約 0.01；結論不值得做，等克拉克決定｜—｜（本次）
- 01:10｜ac｜克拉克決定剩餘張數不做（不接排程、不做畫面），保留程式待 60 日後再回測；PLAN 同步｜—｜（本次）
- 01:20｜ac｜驗證報表「最近的結果」股票名稱加 stock_view 連結（沿用 src/config.js buildStockViewUrl，新分頁）；USER_GUIDE、PLAN 同步｜test 132、build 通過｜（本次）
- 01:30｜ac｜卡片加「K 線圖 ↗」（富邦連結旁）、觀察分點頁大買大賣的股票名稱連到 stock_view；USER_GUIDE、PLAN 同步｜test 132、build 通過｜（本次）

## 2026-12-15 f6：檢查 stock_view 連結（4e20b2e）
- 在正式站用 390／1280px、深淺色各看一次（Playwright，只讀）。連結色對比：淺色 #1d4ed8 在白底 6.70:1，深色 #60a5fa 在 zinc-900 6.97:1，都高於 4.5:1。觀察分點頁每列都沒有溢出；把名稱換成超長字串測試，truncate 仍然有作用（會出現 …）。
- 卡片第 5 行：手機上有「隔天」徽章時，連結會換到下一行並靠左，和沒有徽章的卡片（連結靠右）不一致。在連結外層的 span 加 `ml-auto`，換行後也靠右。桌機不會換行。

## 2026-12-15 ac：給小白看的重點標示
- 23:30｜ac｜克拉克：分點有的寫張數有的寫金額 → 選「兩個都寫」；股價與漲跌要粗體放名稱旁；「進場條件、倒貨壓力那塊要把重點標出來，這系統是給股市小白用」。卡片第一行收盤價＋▲▼漲跌加粗緊跟名稱；分點一律「張數／金額」，缺項用收盤價換算標「約」、排序改用換算後金額，nextday-data branches 補 close；進場條件改「明天怎麼做」四步驟，開盤區間／不做價位／停損價換成實際價格；因子表標「主因」、0 分淡化、加白話說明；分點表合併欄位、前三大加粗；觀察分點頁每列加收盤價。順手修正 entry.limitUpPrice 原為 T 日漲停價（改 T+1）。PLAN §6、USER_GUIDE 4.4／6 同步｜test 134、build 通過；手機 400px／電腦 1200px 截圖檢查｜7a528e6

## 2026-12-16 ac：自選股白話分析（後端）
- 00:40｜ac｜克拉克要求主畫面自選股加小白看得懂的分析；確認：當沖＋短中期都看、舊資料收進「進階資料」、隔離規則只開放自選股區塊。分工：後端 ac（feature/watchlist）、畫面 tw-daytrade-22（feature/watchlist-ui）。新增 lib/nextday/watch.mjs（analyzeStock 純函式、loadWatchAnalysis 讀 Blobs＋快取 watch/{date}/{code}.json）、端點 watchlist-analysis；score.mjs 匯出 loadLite；PLAN 隔離規則與決定、SIGNAL_SCHEMA 格式同步｜test 141（新增 watch.test.mjs 7 項）；正式資料抽查 2603／2471／1303／2610 結論合理｜23bc35f

## 2026-12-16 tw-daytrade-22：自選股白話分析（畫面）
- 00:34｜tw-daytrade-22｜主畫面 PersonalPanel：清單每列名稱後接粗體收盤價＋▲▼漲跌、下一行 badges；「查看資料」改為一句話結論（大字上色、資料日／明天日期／大盤）→ 警示（移到結論正下方最醒目）→ 今天表現 → 趨勢 → 籌碼（外資／投信／融資／券資比各附「這代表什麼」）→ 觀察分點 → 隔天當沖（在清單顯示部位並連 /nextday.html#nd-card-代號）→ 趨勢參考標籤（註明只供參考）；原內容整塊收進「進階資料」<details>。名詞用 Term 元件（title＋點開說明）。**顏色決定：good＝紅（surge）、bad＝綠（ebb）、warn＝金、info＝中性，和台股紅漲綠跌同向；風險等級不用紅綠（低＝中性、中／高＝金），免得高風險顯示綠色被看成安全。** 和數字列重複的 points 不重複顯示（量能／籌碼的 info、和 warnings 同句的警示、有 points 時的趨勢自算句與風險原因）。API 失敗時只在本機開發 fallback 到 sampleWatchAnalysis.json 並標示範例，正式站顯示錯誤不用舊資料。api.js 新增 fetchWatchlistAnalysis（去重、超過 30 檔分批合併）｜test 141＋watchlist-ui 12、build 通過；Playwright＋本機 Chrome 400px／1200px 截圖檢查，無橫向溢出、無 console 錯誤｜03e39a0
- 01:30｜ac｜整合 tw-daytrade-22 的畫面（feature/watchlist-ui 98352b6，fast-forward）；22 的調整全數接受（警示移到結論下方、紅＝好綠＝壞、風險等級不用紅綠、不重複顯示重點、只有本機開發才用範例資料）。補：nextday 頁讀 #nd-card-代號，載入後跳到那張卡片（自選股「看隔日沖卡片」連結用）；融資說明在今天與 5 日方向相反時改寫「方向還不明確」（原本長榮今天增加卻寫「散戶退場」）。USER_GUIDE 加 7.1｜test 141＋11、build 通過；400／1200px 截圖（攔截 API 用範例資料）檢查｜325dd82
- 00:45｜ac｜完成檢查：12/15 22:30 上櫃融資融券逾時，本機 nextday:backfill 補抓（完整）、scoreDay fill 重算 3 檔（5 檔皆「更新」，部位不變：大盤偏空）；PROGRESS 補 12/16 段落｜git 各分支已併入 main；正式站 nextday 200、主畫面含 watchlist-analysis｜2a88f99
- 01:00｜ac｜克拉克：加保險排程，前面都完成就不抓不更新。新增 lib/nextday/safety.mjs（collectGap／scoreGap）、nextday-safety-collect（23:30，`30 15 * * 1-5`，status.complete 或非交易日即結束）、nextday-safety-score（23:45，`45 15 * * 1-5`，沒有「資料不足」即結束，否則 fill）；PLAN、USER_GUIDE 排程表同步｜test 144（新增 safety.test.mjs 3 項）、build 通過｜e77316f
- 01:20｜ac｜克拉克回報自選股搜尋「部分行情來源無法讀取：The operation was aborted due to timeout」。查明：正式站每次搜尋上櫃 openapi 都逾時（本機 0.5 秒正常，Netlify 主機在國外），而且失敗結果被快取 5 分鐘，搜尋不到任何上櫃股。stock-search 改為：失敗的市場用 nextday 最近交易日 stocks.json 補上，補到就不顯示錯誤；有失敗時快取 30 秒。分支 fix/stock-search-fallback；PLAN 隔離規則記錄修改既有端點｜test 144＋11＋新增 fallback 1 項、build 通過｜e8532cd
- 01:35｜ac｜克拉克回報加入自選出現「找不到這檔股票的有效行情」：shared-watchlist POST 也直接抓兩個 openapi，上櫃逾時就驗證失敗。行情讀取抽成 lib/market-quotes.mjs（含 nextday 備援與快取），stock-search 與 shared-watchlist 共用；全部來源都沒有資料才回 503。分支 fix/watchlist-add-fallback｜test 全過、build 通過｜9798743
- 01:55｜ac｜克拉克：加入自選時沒有資料就去補齊 → 選「加入時驗證找不到就即時補查」。lib/market-quotes.mjs 新增 verifyStock（隔日沖 stocks.json → 即時單查 MI_INDEX／TPEx dailyQuotes，含 ETF）、shared-watchlist POST 改用。正式資料實測 8234、0050、006201、00981A 都找得到，9999 正確擋下｜test 全過（新增 verify 3 項）、build 通過｜cc9df45

## 2026-12-16 ac：上一次預測的結果
- ｜ac｜克拉克：每日清單隔天就換新，看不到驗證結果與預測結果。查明資料都在（下拉可選舊日、卡片有「隔天」、報表有「最近的結果」），但預設日永遠是還沒結果的最新清單。新增 PrevOutcomes.vue（最上面列前一個已有結果訊號日的 S1／S2 結果與小結，可切過去）；dates.js hasOutcomes／prevOutcomeDate，下拉標「已有結果（進場 N）／等待結果」；outcome.js summarizeOutcomes；範例索引補 outcomes；USER_GUIDE 4.1、PLAN §6 同步｜test:nextday 146 通過、build 通過（nextday js gzip 118.9 kB）；正式資料截 390 淺色／1280 深色，無 JS 錯誤｜31f049c

## 2026-12-16 ac：stock_view 標出隔日沖訊號
- ｜ac｜克拉克選改進項目 4（stock_view）與 5（整理）。stock_view（分支 feature/nextday-overlay 717224c）：讀 nd／side／lo／hi／stop，K 線標「訊號」「T+1」、進場區間虛線、停損線（用 T+1 開盤價算），上方寫 T+1 結果（日線近似）；新增 node --test 8 個測試、.gitignore 補 node_modules／dist／.env。tw-daytrade：buildStockViewUrl 可帶訊號，卡片（含進場區間、停損 %）、上一次預測的結果、最近的結果（只帶日期與方向）都改用。整理：移除已 merge 的 worktree tw-daytrade-strategy、tw-daytrade-watchlist 與 7 個本機分支（遠端分支未動）｜test:config 6、test:nextday 146、build 通過；正式資料確認卡片連結參數；stock_view 用假資料截 1280／390 與 T+1 未到三種畫面｜a686755

## 2026-12-16 ac：寫入端點來源檢查
- ｜ac｜克拉克選「只檢查 Origin」（不加 token、不加流量限制、不關回補）。新增 lib/origin-guard.mjs：有 Origin 須同網域或 tw-daytrade.netlify.app（localhost 只在 netlify dev）；沒有 Origin 看 Sec-Fetch-Site，same-origin／none（網址列打開，README 的回補用法）放行，其餘與 curl 回 403。套用 shared-watchlist 的 POST／DELETE（GET 不變）與 backfill-history／backtest／institutional；backfill-status 唯讀不動。_test-integration-backfill 改帶 sec-fetch-site: none。README、PLAN §8 同步｜npm test 全部通過（新增 test:origin-guard 6 個）、build 通過｜8732a0d

## 2026-12-17 ac：進場區間與大盤濾網檢查
- ｜ac｜克拉克選 1（開盤區間是否太窄）、2（偏空不做多）。用正式站 31 天 outcomes 與 computeOutcome 模擬：現行 [−1, 3] 最好，放寬都變差，不改；偏空不做多已是現行規則、資料支持；中性半倉約打平列入觀察。結果寫入 PROGRESS。另修 stock_view 均線位置卡片數字重疊（459eb56），刪除已 merge 的本機分支｜—｜30676bf


## 2026-12-17 ac：移除 stock-point 整合
- ｜ac｜克拉克決定拿掉 stock-point：POINT 分數驗證沒有預測力、方向相反（前 20 名之後 20 日 −4.52%，股票池 −2.55%，最低分組 +0.60%；見 stock-point 分支 fix/remove-public-save 的 docs/分數驗證.md），且 stock-point 的 /api/save-scan 沒有保護，任何人可覆蓋本專案讀取的資料。刪除 lib/stock-point.mjs 與 docs/stock-point-blob-integration.md；stock-detail 不再讀取、不再回傳 stockPoint；PersonalPanel「進階資料」拿掉 STOCK POINT 技術分析區塊與說明文字；USER_GUIDE 同步。stock-point 專案本身不改；Netlify 上 4 個 STOCK_POINT_* 環境變數未動，由克拉克決定是否刪除｜npm test、build 通過；Playwright＋本機 Chrome 400／1200px 截自選股詳細資料（攔截 API 用假資料），無橫向溢出、無 JS 錯誤｜7d447a7

## 2026-12-17 ac：把 sss 收進 tw-daytrade（sss 退役）
- ｜ac｜克拉克決定採「收進系列」：sss（Cloudflare Workers + D1，2026-09 後沒動，workers.dev 回 1042）退役，有用的部分收進來，避免重複。比對結果：注意股／處置股隔日沖早就有（上市＋上櫃，sss 只有上市），缺的是「來源失敗要寫未知」；月營收、ATR 參考停損停利 tw-daytrade 沒有。分支 feature/sss-merge：
  - 資料原則：新增 docs/DATA_PRINCIPLES.md（缺資料不填零、標資料日期、狀態、公式版本與未知項目），對照首頁、自選股、隔日沖目前做到哪裡，列出刻意不收的 sss 內容與原因。
  - 自選股白話分析（lib/nextday/watch.mjs）：新增 `atrPlan`（ATR14，停損＝收盤−1.5×ATR、停利＝收盤+3×ATR，風險報酬 1：2，公式 atr14-1.5x-3x.v1，不足 15 天完整資料就不給價格）、`riskData`（注意／處置 true／false／null）、`dataStatus`（資料日、分析版本 watch.v2、設定版本、缺的資料）。注意／處置來源失敗時在警示區寫「狀態未知（不代表沒有）」，不進標籤與結論。`WATCH_VERSION` 加進快取戳記，舊快取自動失效。
  - 月營收：新增 lib/monthly-revenue.mjs（證交所 t187ap05_L、櫃買 mopsfin_t187ap05_O，每市場逾時 5 秒、成功快取 6 小時、失敗回 unknown＋原因）；修改既有端點 stock-detail 加 `monthlyRevenue`；新增 MonthlyRevenueCard.vue，放在「查看資料」白話分析下方、進階資料上方。
  - 畫面：WatchlistAnalysis.vue 加「參考停損／停利（ATR）」區（標「只是參考，不是買賣建議」）與資料狀態列；名詞解釋加注意股、處置股、ATR、停損、停利、風險報酬比、月營收、月增率、年增率。
  - 文件：README、STRATEGY_GUIDE §4、PLAN 隔離規則、SIGNAL_SCHEMA、USER_GUIDE 7.1 同步。
  - 已知限制：Netlify 主機連櫃買 openapi 常逾時（12/16 已知），上櫃股的月營收在正式站可能常顯示「未知」；之後可考慮用 Blobs 保存最近一次成功的清單。
  ｜npm test 全部通過（test:nextday 152、新增 test:monthly-revenue 7、watchlist-ui 15、stock-detail 12）、build 通過；Playwright＋本機 Chrome 對 vite preview 截 390／1280px：其他 API 讀正式站，白話分析用本機新程式讀正式站 nextday-data 計算、月營收即時讀官方 openapi（只讀），1303、2330、2603、8069 數字合理；另截「來源全部失敗」畫面確認顯示「未知」不顯示 0；無橫向溢出、無 console 錯誤｜7d447a7

## 2026-12-17 ac：月營收 Blobs 備援
- ｜ac｜克拉克同意。lib/monthly-revenue.mjs：官方清單抓成功就存 Blobs（monthly-revenue／latest-TWSE、latest-TPEx）；官方失敗改用存下的清單，回傳 fromBackup 並在來源註明日期，備援結果只快取 1 分鐘以便官方恢復後換回；沒有備援才回 unknown。Blobs 出錯不影響查詢。DATA_PRINCIPLES 同步｜test:monthly-revenue 10、npm test、build 通過｜a4362d3


## 2026-12-17 ac：回補 2026 全年與長期警示
- ｜ac｜克拉克要求回補到一年，後改為補完 2026。本機 backfill 01/02–10/29（197 個交易日；15 天來源逾時，重跑後全部完整）→ gapfill 4 段＋補漏（約 1,170 筆）→ score 重建歷史訊號（10/30 以後不動）→ outcome 算 T+1 與報表。結果「建議要做的做多」全年 986 筆、平均 −0.41%，先前 11～12 月的 +0.37% 是短期現象。趨勢標籤對大盤：平均有超額，但中位數沒有，下半年為負。結果寫入 PROGRESS。克拉克同意加警示：outcome.js `longRunWarning`（報表 S1_ACTIONABLE all，進場 ≥100 且平均為負才顯示）；App 開頁即讀報表，在每日清單、驗證報表顯示｜npm test 全部通過（ui-outcome 新增 1 項）、build 通過；Playwright＋本機 Chrome 讀正式資料截 390／1280px，無橫向溢出，唯一 404 為 12/17 結果尚未產生（既有行為）｜31b9f5e

## 2026-12-17 ac：長期提醒移到最下面
- ｜ac｜克拉克要求長期提醒不要放最上面：改放每日清單與驗證報表最下面（LongRunWarning.vue）。另查晚間補算偏晚：12/16、12/17 融資融券都在 22:30 才抓到（證交所「當日晚間彙整後即時公布」，沒有固定時間）。曾做 20:00～22:45 每 15 分鐘補抓／補算，克拉克決定排程照舊不改，已撤回｜npm test 全部通過、build 通過；Playwright 讀正式資料截 390／1280px 確認提醒位置在頁尾｜6406326
- ｜ac｜克拉克要求每日清單把建議要做的排最前面：sort.js 加 `positionRank`，先依部位（全倉 → 半倉 → 不做），組內維持高風險排後、分數高到低；依類股分組沿用排序。SIGNAL_SCHEMA、USER_GUIDE 同步｜ui-sort 新增 1 項、npm test、build 通過｜6406326
- ｜ac｜克拉克：訊號日選單「等待結果／已有結果」會誤會。改為「做多 N／放空 N · 還沒對答案」與「已對答案：進場 N 檔」（沒進場寫「隔天沒有進場」）；USER_GUIDE 同步｜ui-group 測試更新、npm test、build 通過｜dbca358

## 2026-12-25 ac：驗證中心
- ｜ac｜克拉克選「一頁總覽」（不改各自的計算），可加圖表。新增獨立頁 /validation.html（vite --mode validation，不載入 PrimeVue／Tailwind，gzip 31.7 kB）：隔日沖「建議要做的做多」與對照組、首頁觀察榜四種回測，同一種卡片（次數、平均、中位數、賺的比例、每 1 萬元、停損次數、白話結論，不到 100 次不下結論），最上面一句總結；逐月長條圖兩張（dataviz 預設色、hover／Tab 看數字、表格檢視）；趨勢標籤 20 日平均與中位數（未扣成本、不下結論）。來源讀不到寫「不代表是 0」。報表 summarize 加 medianNetPct、buildReport 加 monthly（S1_ACTIONABLE、CONTROL），正式站要等下一次 outcome 排程才有逐月資料。首頁導覽、隔日沖頁加入口；nextday.html#report 直接開驗證報表。新發現：建議要做的做多 1,004 次有 494 次（49%）打到停損，中位數 −2.77%。可下結論的 5 項全部長期賠錢。SIGNAL_SCHEMA、USER_GUIDE 5.1、README 同步。另：tw-daytrade-cd 對話完成盤中分鐘資料評估（research/intraday 3c0c933，未 merge）｜npm test 全部通過（新增 test:validation 8、outcome 1）、build 通過；本機用正式 outcomes 229 天重建報表（與正式站 1,004 筆／−0.40% 一致），Playwright＋本機 Chrome 截 390 淺色／1280 深淺色，無橫向溢出、無 JS 錯誤｜a90fad2

## 2026-12-25 ac：我的交易
- ｜ac｜克拉克想用券商每天寄的成交回報，跟前一晚的預測比較並做後續推測。券商查不到個人 API，所以用貼上的方式。先做了本機版，克拉克改要伺服器版，而且「不用當個人資料的庫存，只針對貼上的資料和選的日期分析」，本機版已經收掉。
  - lib/mytrades.mjs：parseFills（tab 或多個空白）、summarizeDay（均價、當沖損益、手續費折扣與最低 20 元、當沖稅）、compareWithList（用同一套 computeOutcome；清單外假設做多）、diffWithSystem（進出場比較、停損以下加碼、持有時間）、explain（白話說明）、stockHistory、analyzeTrades（只讀 Blobs）。
  - 新增端點 my-trades（POST、來源檢查、長度上限 50 KB、不寫入、不記錄內容）。
  - 隔日沖頁新增「我的交易」分頁 MyTradesPanel.vue：總結、每檔你 vs 系統規則的長條、比較表、白話說明、接下來（最新清單、過去 60 個訊號日的紀錄）。手續費折扣只存在瀏覽器。
  - 用克拉克提供的一天實際成交、正式 Blobs 唯讀實測，結果跟手算一致（個人交易細節不寫進 repo）。本機跑約 5～8 秒，主要是本機連線延遲；歷史從 120 天降為 60 天。
  - USER_GUIDE 5.2、README 同步。
  ｜npm test 全部通過（新增 test:my-trades 8）、build 通過；Playwright＋本機 Chrome 截 390 淺色／1280 深色，無橫向溢出、無 JS 錯誤｜5543df3

## 2026-12-25 ac：我的交易補強
- ｜ac｜克拉克覺得畫面跟預想落差大，選了全部：價位對照圖、清單外為什麼沒選、預測細節、隔天推測，外加「對我實際做的股票用原本條件做自選預測」。手續費折扣預設 2.8 折（f183474）一起上。
  - lib/nextday/predict.mjs：poolCheck（候選池條件逐項過／不過，跟 selectPool 同一套）、loadPredictContext（一天的個股 5 日、分點、大盤、清單、回吐率、已快取的 5 日集中度）、predictStock（清單上用原訊號；否則 buildSignal 自己算、標「自選試算」）。只讀不寫。
  - analyzeTrades：每檔附 fills、prediction（前一晚）、predictionOutcome、nextPrediction（交易當天收盤後對隔天）、history；移除 followUp。同一次分析內 Blobs 讀取去重（memoStore）。explain 加 predictionSentences（沒選的原因、判斷與部位原因、方向對不對、開盤與買價是否在預測區間）。
  - 前端：PriceLevels.vue（SVG 時間 × 價格，dataviz 預設色、hover／Tab、看數字表格）、PoolChecks.vue；前一晚／隔天預測直接用 SignalCard。
  - 用正式 Blobs 唯讀實測一天實際成交，內容合理（個人交易細節不寫進 repo）；本機約 10 秒（本機連線延遲），上線後要看正式站耗時。
  - USER_GUIDE 5.2 同步。
  ｜npm test 全部通過（新增 predict 2、my-trades 1）、build 通過；Playwright＋本機 Chrome 截 390 淺色／1280 深色，無橫向溢出、無 JS 錯誤｜691e3ed

## 2026-12-25 ac：我的交易改成比較式
- ｜ac｜克拉克：「每檔損益：你 vs 系統規則」「價位對照圖」都不用；只留前一晚和隔天的預測，改成比較式，一眼看出前一晚的預測狀況和隔天的預測，用來判斷這檔隔天能不能再做。
  - 新增 src/nextday/lib/compare.js：buildCompare（前一晚 vs 隔天 10 列比較、變化變好／變差、重點）、verdictOf（隔天可以做／不建議做與原因）。
  - positionReason 移到 lib/nextday/predict.mjs，prediction／nextPrediction 帶 positionReason。
  - MyTradesPanel：總結剩 3 格；每檔一張卡（結論、比較表、重點、可展開的詳細說明與完整卡片）。刪除 PriceLevels.vue、PoolChecks.vue、你 vs 系統規則長條與比較表。
  - USER_GUIDE 5.2 改寫。
  ｜npm test 全部通過（my-trades 新增 buildCompare 1）、build 通過；用正式 Blobs 唯讀實測一天實際成交，Playwright＋本機 Chrome 截 390 淺色／1280 深色，無橫向溢出、無 JS 錯誤｜2cac069

## 2026-12-25 ac：放空條件放寬
- ｜ac｜克拉克測試自己的成交後發現，放空的股票隔日沖分點大買、倒貨壓力高，清單卻沒列。查出兩道關卡：候選池要求漲幅 ≥ 6%（約 6 成分點大買的股票在這關被擋），以及放空要倒貨壓力 ≥ 60、承接力 < 50。回測 2026 全年：單看分點大買／壓力高去放空整體是負的（壓力 ≥ 60 平均 −0.35%）。克拉克決定改成「倒貨壓力 ≥ 50、漲幅 ≥ 3%」，並要清楚標註條件。
  - config 2026-12-25.1：labels.s2PressureMin 60 → 50；新增 pool.s2MinChangePct 3。
  - selectPool：漲 3%～6% 的股票進池但 shortOnly（標「只看放空」）；buildSignal 對 shortOnly 判斷偏多改 NONE；scoreDay 對 shortOnly 先算倒貨壓力，不到 50 不抓集中度，算出來不是 S2 不列。
  - 自選試算（predict.mjs）套同一套規則；poolCheck 漲幅條件改寫成「≥ 3%（≥ 6% 才看做多）」。
  - 標註：放空卡片「明天怎麼做」加一行「為什麼列放空」（逐項寫這檔的漲幅、倒貨壓力、承接力）；參數頁加候選池漲幅與放空完整條件；旗標「只看放空」說明、試行門檻改 50–69；名詞解釋、USER_GUIDE 4.4 加「什麼股票會列進來」做多／放空對照表；PLAN 3.1／3.4、SIGNAL_SCHEMA 同步。
  - 回測（未含承接力條件）：壓力 ≥ 50 且漲 ≥ 3% 進場 467 筆、平均 −0.16%、停損 57%；其中新增的漲 3%～6% 35 筆平均 +0.18%，樣本少。舊訊號不重算，從下一次排程起用新規則。
  ｜npm test 全部通過（strategies 新增只看放空 1、候選池與標籤門檻更新）、build 通過；Playwright＋本機 Chrome 截放空卡片 390、參數頁 1280 深色，無橫向溢出、無 JS 錯誤｜3254229

## 2026-12-25 ac：個股分點整理
- ｜ac｜克拉克：觀察分點頁目前是各分點分開列，想加個股角度的整理，五家裡有三家符合大買大賣就列出來。
  - 「符合大買大賣」用頁面上同一份名單：該分點當天大買或大賣前 10 名（只算上市櫃普通股）。
  - branches.js 新增 overlapStocks(cards, minCount)：依股票彙整出現的分點家數、買／賣家數、每家金額、合計淨買賣（金額缺時用收盤價換算，換算不了不寫合計）；依家數、再依合計金額排序。
  - BranchDayPanel 最上面加「個股分點整理」卡片（MIN_OVERLAP = 3），每檔可連到 stock_view，清單內的標分頁並可跳到卡片。
  - 正式資料 12/18～12/24 每天 8～14 檔符合。USER_GUIDE 6 同步。
  ｜npm test 全部通過（ui-branches 新增 1）、build 通過；Playwright＋本機 Chrome 用正式資料截 390 淺色／1280 深色，無橫向溢出、無 JS 錯誤｜86ce564

## 2026-12-25 ac：個股分點整理改版
- ｜ac｜克拉克：只看同方向；排版太難讀；要列承接力、倒貨壓力、當沖風險。
  - branches.js：overlapStocks 換成 sameSideStocks（≥ 3 家一起大買／一起大賣，分兩組；另一方向的分點記在 others）。
  - nextday-data 新增 type=scores&codes=（最多 40 檔，用 loadPredictContext＋predictStock，清單上的用原訊號，其他自選試算；只讀）；api.js fetchScores。
  - BranchDayPanel：「一起大買」「一起大賣」兩張表（股票、收盤漲跌、幾家與合計金額、三個分數，顏色同卡片門檻），下一行列各分點金額；範例資料不讀分數。
  - 發現：12/23～12/24 不少權值股投信與外資大量反向（疑似年底 ETF 調整），承接力的投信／外資因子是全有或全無，所以多檔分數相同，屬資料本身。
  ｜npm test 全部通過（ui-branches 改 sameSideStocks 1）、build 通過；Playwright＋本機 Chrome 用正式資料（分數本機唯讀試算）截 390 淺色／1280 深色，無橫向溢出、無 JS 錯誤｜86c07d6

## 2026-12-27 ac：補 2026 資料缺口、報表改用快取
- ｜ac｜克拉克要補齊驗證中心的缺口，並準備回補 2025。
  - 缺口一：2/11、4/02、7/09、9/24、10/22 的「隔天」落在休市日（2/12、4/06、7/10、9/28、10/23，手動假日表沒列），結果一直算不出來。nextTradingDate(date, index) 改成先跳過索引裡標成休市的日子；outcomeDay 遇到訊號記的隔天其實休市時，改用下一個實際交易日並修正訊號檔；watch、predict 同步。
  - 缺口二：10/30、11/02 兩次回補的範圍都沒包到，沒有清單；本機 nextday:score 重建（10/30 0 檔、11/02 3 檔）。
  - 補完：清單 237 天、結果 236 天（12/24 等 12/28）；偏多觀察 2,260 筆、進場 1,208、期望值 −0.51%（不變）。
  - 報表：refreshReport 每天讀全部結果檔（234 天 3.5 MB，本機 11～17 秒），補 2025 後會逼近排程 30 秒上限。改成 loadReportDays：存精簡快取 ref/report-cache.json（做多／放空保留完整內容，其餘只留報表用欄位），只重讀新的或 computedAt 變了的日子；測試確認報表與讀全部檔案相同。
  - 正式站「我的交易」實測：合成成交 3 檔，2.6 秒（冷）／1.6 秒。
  - 刪除 GitHub 上 6 個已合併的舊分支。
  ｜npm test 全部通過（outcome 新增 3 項）、build 通過｜（未 merge）

## 2026-12-27 ac：訊號日改日曆
- ｜ac｜克拉克：回測資料要補到 2024 年（約 700 個交易日），訊號日用下拉選單不適合，改成日曆式或更好的設計。
  - 新元件 SignalDatePicker.vue：◀ 日曆 ▶ 「最新」。日曆用 PrimeVue DatePicker（彈出式、不能手打），最舊～最新之外不能選，中間沒有資料的日子（週末、休市、沒有訊號）是灰色；點月份／年份可以快速跳到別的月、別的年。◀ ▶ 只跳有資料的日子。DatePicker 約 110 kB，用 defineAsyncComponent 拆檔，主檔維持 451 kB（不加拆檔會超過 500 kB 警示）。
  - 每日清單／觀察分點：日曆格子下方加小點，實心＝已對答案、空心＝還沒對答案（形狀不同、用 currentColor，選中時也看得到），日曆下方附說明。日期欄旁寫星期幾與摘要（做多 N／放空 N、補算、已對答案／還沒對答案）。可選的日子只留有訊號的交易日（全都沒有時退回全部交易日）。
  - 我的交易的「交易日」也換成同一個元件（不加小點）。
  - dates.js 新增純函式 dateSummary、pickableDates、dateMark、stepDate、isoToDate、dateToIso、missingDates、weekdayLabel；dateOptionLabel 改用 dateSummary。theme.js 加 datepicker、inputtext token 與中文日曆文字（星期、月份、上個月／下個月等 aria 文字）。USER_GUIDE 4.1、5.2 同步。
  ｜npm test 全部通過（新增 test/nextday/ui-dates.test.mjs 7 項，test:nextday 166）、build 通過；Playwright＋本機 Chrome 讀正式資料截 390 淺色／1280 深色（日曆打開、年份檢視、我的交易），無橫向溢出、無 JS 錯誤，唯一 404 為 12/24 結果尚未產生（既有行為）；Esc 可關閉日曆｜（未 merge）

## 2026-12-27 ac：拿掉我的交易
- ｜ac｜克拉克：拿掉「我的交易」功能與畫面。
  - 刪除：隔日沖頁「我的交易」分頁（App.vue VIEWS、openCardFromMine）、MyTradesPanel.vue、src/nextday/lib/compare.js、api.js 的 analyzeMyTrades 與 tradeDateOptions、nextday.css 只給它用的 .nd-select 樣式（含瀏覽器存的手續費折扣 nd-my-trades-fee 的讀寫）。
  - 刪除：端點 netlify/functions/my-trades.mjs、lib/mytrades.mjs、test/unit/mytrades.test.mjs 與 package.json 的 test:my-trades。
  - 保留：lib/nextday/predict.mjs（loadPredictContext、predictStock、poolCheck、positionReason）與其測試，觀察分點頁「個股分點整理」的分數（nextday-data type=scores）還在用；SignalDatePicker 保留給訊號日。
  - 文件：USER_GUIDE 刪 5.2；README 的更新說明改成已移除。
  ｜npm test 全部通過（移除 test:my-trades）、build 通過（nextday 主檔 437.5 kB）；Playwright＋本機 Chrome 讀正式資料截 390 淺色／1280 深色，分頁剩 每日清單／驗證報表／觀察分點／參數，觀察分點的個股分點整理分數正常，無橫向溢出、無 JS 錯誤，唯一 404 為 12/24 結果尚未產生（既有行為）｜（未 merge）

## 2026-12-28 ac：回補 2025
- ｜ac｜克拉克要回補到 2024，後改為只補 2025、補完再看狀況。直接寫正式 Blobs（另寫好的本機抓再上傳工具留在 feature/local-backfill，未用）。
  - collect 2024-10-01～2025-12-31（2024-10～12 只當回吐率 60 日暖身，不算訊號）。Netlify Blobs 403 與來源 fetch failed 零星出現；連續 3 天失敗時停 15 分鐘、間隔改 20 秒；不完整日 --force 重抓兩輪後全部完整。
  - gapfill 6 段＋3 段接縫，共補 782 筆；score 2025-01-02～2026-03-31（298 個交易日，2026 Q1 也重算，因當初沒有前 60 日分點）；outcome 同範圍。
  - 報表 479 天（2025-01-02～2026-12-23）。建議要做的做多 1,775 次進場、勝率 34.5%、平均 −0.61%（2025：762 次、31.6%、−0.87%；2026：1,013 次、36.7%、−0.41%）；全部做多 −0.67%；放空 115 次 −0.25%；對照組 −0.85%。
  - 正式站在 Blobs 限流時讀索引曾慢到 90 秒；報表已改快取（deea130）。
  ｜每個交易日都有訊號與結果｜—

## 2026-12-30

- ac｜三站互連：首頁、隔日沖、驗證中心頁首加共用導覽 SiteNav（清單在 config.js SITE_LINKS），第四項連 stock_view；stock_view（協作對話做）頁首加「台股工具」連回三頁、隔日沖訊號框加「回隔日沖卡片 →」｜測試、build 通過；正式站四頁導覽與連結驗證正確｜tw-daytrade cd0d8e5、stock_view 547998d
- ac｜富邦 e-Broker（fubon-ebrokerdj.fbs.com.tw）18:30 起整站 HTTP 410（本機也一樣），分點、主力排行、集中度全抓不到，18:45 計分 0 檔。官方買賣日報表要驗證碼、FinMind 分點要付費，改找 MoneyDJ 同款頁：富邦仍優先，失敗依序用永豐金／康和／凱基／元富／國泰；備用站逾時後下次換下一站。12-22～29 五天 17,576 列 × 7 欄與富邦存檔逐筆比對 0 不一致（國泰 12-24 抓不到，排最後）。狀態記錄每個來源的 host、索引記 backup、計分記 zcoBackupHosts；頁面加「從備用站抓的」說明與「資料來源抓不到／還沒公布」警示。克拉克決定卡片「富邦個股頁」連結不改｜23:30 保險收集從永豐金補齊（732 列分點、主力排行各 50）｜edb2f5e
- ac｜23:45 保險計分沒補算：規則只看「大盤資料不足」或「訊號標資料不足」，0 檔時兩者都不成立。手動 fill 重算 12-30（做多 1、放空 2，28 秒）；修正規則：計分時缺的來源後來補齊就整天重算｜正式站 12-30 清單出現、警示正確｜ff817ef

## 2026-12-31

- ac｜新增飆股（波段）頁 /surge.html：只用每日收盤資料（lite），三條件 ① 強勢連板（10 天 2 根漲停＋5>10>20 日線）② 多頭突破＋法人買 ③ 多頭突破（5>10>20>60、突破 20 日高、量 ≥2 倍）；回測 2025-01～2026-12（隔天收盤買、跌破 10 日線出場、最多 20 天、扣 0.6%），出場平均 +1.3／+0.7／+0.4%，對照 −0.2%；箱型突破、投信連買、外資連買、軋空不如對照，不採用。排程 nextday-surge 18:55／20:55／22:55／23:55 寫 surge/（不動 nextday 資料）；scripts/surge-backfill.mjs 回補 484 天；前端由協作對話做；stock_view 導覽加飆股｜測試、build 通過；正式站 API 484 天、12-31 共 32 檔，頁面 390／1280 正常、無錯誤｜tw-daytrade 167328d、stock_view 7628a4a
- ac｜飆股頁改名「飆股賭場」（四站導覽與 stock_view 同步）；名單改重點卡片：頂部一句結論（新出現幾檔、幾檔離出場線不遠），新出現在前、之前出現過的摺疊（回測只算第一次出現），每檔一句重點＋離出場線遠近三色（≤8%／8～15%／>15%）｜測試、build 通過；正式站 12-31 顯示新出現 14 檔、無錯誤｜tw-daytrade 7d3c853、stock_view dc4e670
- ac｜飆股賭場：標處置股／注意股（讀當天 stocks.json；歷史只補最近 60 個交易日）；離出場線改「看錯的話」說法；每檔直接給結論（可以追／小量追／優勢小／別追，依回測分組：連板 2～3 根且離線 ≤15% +2.2%、>15% +1.2%、突破類 +0.5%、4 根以上 0.0%；處置股一律別追，未回測），判斷條件與數字寫在頁面「怎麼判斷」；沒有一組適合放空。取消「之前出現過」摺疊（持續出現的連板不比第一次差）｜測試、build 通過；正式站 12-31 可以追 7／小量追 2／優勢小 9／別追 14、處置標記 3 檔、無錯誤；surge 484 天重寫｜93b6ec5
- ac｜飆股賭場卡片：代號名稱直接連 K 線圖（拿掉底部連結）；在隔日沖清單上的加紫色標籤「也在隔日沖清單 →」連到卡片；深色模式結論標籤改深色字｜測試、build 通過；正式站 32 檔名稱連結、6 檔隔日沖標籤可跳到卡片、無錯誤｜d0e1318
- ac｜飆股賭場加「出場線是什麼」說明（10 日線、收盤跌破才賣、會跟著墊高、每天要重看、最多 20 天），卡片「?」連過去；四頁共用導覽 SiteNav 改膠囊分頁樣式（目前頁填色、外站前分隔線、手機一行）｜測試、build 通過；正式站四頁新選單、目前頁正確、無錯誤｜6ec6e01
- ac｜飆股賭場說明改寫：每點「粗體關鍵字：短句」、重點數字粗體、長段落拆清單（頁首、風險、三條件、結論區、怎麼判斷、出場線、分組說明、回測欄位）；config 規則文字用 **…** 標粗體，view.js richText 先跳脫再轉 <strong>｜測試、build 通過；正式站說明粗體正常、無錯誤｜713a504

## 2027-01-01

- ac｜飆股賭場改買賣規則（克拉克選）：隔天收盤買（收盤鎖漲停＝買不到、放棄），第 10 個交易日收盤賣，期間收盤跌 10% 停損，扣 0.6%。重算「實際買得到」數字：可以追 1,235 次 賺 42%／平均 +1.5%／中位 −3.3%；優勢小（併入原小量追）+0.1%；別追（≥4 根）−0.6%；對照 −0.3%。界線 3/4/5 根 × 10/15/20% 驗證：可以追兩年都賺、別追都賠。頁面加「數字的基準」（期間、算法、成本、買不到、對照、沒算進去的）；追蹤加「買不到」「停損」。處置股改只加警示（協作對話用官方處置紀錄回測：491 筆看不出較差，但 46% 停損、成交無法驗證）。日期月曆（協作對話 SurgeDatePicker）；stock_view 導覽改膠囊（協作對話）｜測試、build 通過；正式站三組、基準、月曆正常、無錯誤；12-31 清單與追蹤用新規則重算寫入（181 筆：已賣 68、持有 65、買不到 34）｜tw-daytrade 20447bf、stock_view 84ef239
- ac｜飆股賭場版面重排（克拉克：以電腦版為主）：風險框精簡並排、摘要後直接接卡片（1440 寬 3 欄／900 寬 2 欄），說明全部收進下方「規則與數字的基準」6 個折疊區（錨點自動展開），去掉重複說明、卡片停損行縮短、離 10 日線不用綠色；風險框「約 N 次 1 次停損」改由設定檔算。首頁、隔日沖、驗證中心內容寬度統一 1280（協作對話做版面，我合併驗收）｜測試、build 通過；正式站四頁 1280 寬、無錯誤；飆股第一張卡片 519px（原 1,825px），看基準可展開｜tw-daytrade 07f83ad
- ac｜飆股賭場三組（可以追／優勢小／別追）各自一個區塊（上緣與底色帶組色），別追改成預設展開（克拉克要求）｜測試、build 通過；正式站三組都顯示全部卡片（7／11／14）、無錯誤｜10d434c
- ac｜飆股賭場股價顯示比照隔日沖：緊跟在名稱後、價格與漲跌一起上紅綠色粗體、加 ▲▼ 與「元」（克拉克：原本超不明顯）｜測試、build 通過；1440 淺／深色、390 無溢出、無錯誤｜42f6aec
