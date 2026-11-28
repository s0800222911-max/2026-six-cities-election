# 2026 六都首長即時開票戰情室

本專案包含手機優先的六都開票前端，以及 Cloudflare Worker 資料代理範本。前端預設每 30 秒更新一次；在官方資料介接尚未確認前，不會顯示任何虛構或新聞媒體轉載票數。

## 目前已完成
- 六都首長開票看板版型（手機/桌面自適應）
- 候選人票數排序、第一與第二名差距、投開票所進度欄位
- 30 秒輪詢、手動更新、暫停/恢復
- 更新失敗與未設定 API 的明確狀態
- Cloudflare Worker CORS/快取控制代理範本

## 重要：官方資料介接尚待確認
中選會行動版頁面 `https://vote.cec.gov.tw/2026-local/zh-TW/indexM.html` 是動態查詢頁。公開可見的頁面資訊不足以確認其即時票數 JSON/XHR API 與欄位結構。本專案不會假裝已找到 API，也不會以新聞頁或硬編碼數字代替中選會資料。

需先在瀏覽器開啟中選會頁面，使用開發者工具 Network，篩選 Fetch/XHR，選擇「直轄市長」，確認載入候選人票數時呼叫的官方資料網址及 JSON 欄位。再將該 URL 設為 Worker 的 `CEC_DATA_URL`，並依實際欄位完成 `normalizeCecPayload()`。

## 部署方式

### 1. 部署 Worker
1. 建立 Cloudflare 帳號，進入 Workers & Pages → Create → Worker。
2. 貼上 `worker.js`。
3. 在 Worker Settings → Variables and Secrets 設定 `CEC_DATA_URL`（確認為中選會官方即時資料端點後才設定）。
4. 依實際 JSON 結構完成 `normalizeCecPayload()`，部署後測試 Worker URL 回傳格式。

### 2. 部署前端
1. 將 `index.html` 放進 GitHub repository。
2. GitHub → Settings → Pages → Deploy from a branch，選 `main` 與 `/ (root)`。
3. 編輯 `index.html`，將 `const API_URL = "";` 改成 Worker URL。
4. 儲存後，GitHub Pages 會提供公開網址。

## Worker 預期輸出格式
```json
{
  "updatedAt": "2026-11-28T18:30:00+08:00",
  "cities": {
    "臺北市": {
      "status": "開票中",
      "counted": 1000,
      "total": 1800,
      "candidates": [
        {"name": "候選人甲", "party": "政黨名稱", "votes": 123456},
        {"name": "候選人乙", "party": "政黨名稱", "votes": 120000}
      ]
    }
  }
}
```

此範例只描述前端與代理間的標準化格式，不是中選會真實資料或真實票數。正式上線前必須完成六都資料映射，並確認資料來源使用及更新頻率符合中選會網站規範。
