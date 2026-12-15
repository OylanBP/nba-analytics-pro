# 籃球分析 v5.0

由 Capacitor 將網站程式與公開資料快照打包，使用系統本機通知。套件識別碼預設為 `io.github.oylanbp.courtinsights`，發行前需在兩家商店確認可用性。收藏僅限本裝置。原生程式只從 GitHub Pages 更新資料，變更程式需重建。

## 建置

在 app 目錄使用 Node 24 執行 `npm ci --ignore-scripts`。Android 需 Java 21、Android SDK 36，iOS 需 macOS、Xcode 26 及 Swift Package Manager。

- Android 執行 `node prepare.cjs android`，接著在 android 目錄執行 `./gradlew assembleDebug bundleRelease`。
- iOS 執行 `node prepare.cjs ios`，接著使用 Xcode 開啟 ios/App/App.xcodeproj。選 App 和模擬器進行測試。
- GitHub Actions 的 Mobile builds 提供測試 APK、未簽署的 AAB 及 iOS 模擬器壓縮檔。這些檔案不含商店簽署金鑰。請勿將金鑰、憑證或密碼提交至公開專案。

## 發行前檢查

- 用實機試用首次下載、離線啟動、允許及拒絕通知、取消收藏與改期同步。首次開啟和按「同步」時依收藏重建最多 32 場提醒。裝置可能延後通知。
- 公開隱私頁為 https://oylanbp.github.io/nba-analytics-pro/privacy.html 。核對第三方資料與圖像的散布權限，準備商店截圖、內容分級及隱私揭露。
- Android 使用自有上傳金鑰簽署 release AAB，iOS 設定簽署團隊及發行設定後封存實機版本。須由有權限的開發者帳號提交審查。
- 修改網頁程式時需同步調整 sw.js 快取版本並重新執行 Mobile builds。資料更新不需重建 App。
