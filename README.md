# BillSpilt

LINE 出遊分帳服務（類 lightsplit.com），主打多國旅遊、單帳本多幣別、債權轉移、AI 收據解析。

- **Web / PWA / LIFF**：Vue 3 + Vite + Tailwind，部署 Cloudflare Pages
- **API**：Hono + Cloudflare Workers + D1 + Durable Objects + R2
- **LINE**：Login（PC SSO）+ LIFF（行動嵌入）+ Messaging API（聊天室記帳）
- **AI**：Gemini `gemini-3.1-flash-lite` 收據多模態解析
- **i18n**：預設 zh-TW

## Monorepo 結構

```
apps/
  api/         Cloudflare Workers（Hono + drizzle + D1）
  web/         Vue 3 PWA → Cloudflare Pages
packages/
  shared/      共用 zod schema、型別、money helper
```

## 開發

```sh
# 安裝
pnpm install

# 產生 / 套用 D1 migration（本機）
pnpm db:generate
pnpm db:migrate:local

# 同時啟動 web :5173 與 api :8787
pnpm dev

# 型別檢查 + 建置
pnpm typecheck
pnpm build
```

LINE webhook 在開發環境可用：

```sh
cloudflared tunnel --url http://localhost:8787
```

## 部署

CI 會在推送到 `main` 時自動 deploy。手動：

```sh
pnpm db:migrate:remote
pnpm deploy:api
pnpm deploy:web
```

## 必要環境變數（Workers secrets）

`SESSION_SECRET`、`LINE_CHANNEL_ID`、`LINE_CHANNEL_SECRET`、`LINE_LOGIN_CHANNEL_ID`、`LINE_LOGIN_CHANNEL_SECRET`、`LIFF_ID`、`LINE_BOT_ACCESS_TOKEN`、`GEMINI_API_KEY`

## 階段

- **MVP**：Login/LIFF、建立帳本、單幣別 expense、平均分攤、餘額、Bot 4 條指令、audit log
- **V1**：多幣別 + ECB、settlements + 化簡、債權圖、即時同步（DO + WS）、剩 6 條 Bot 指令
- **V2**：AI 收據解析、卡組織匯率、CSV 匯出、Web Push
