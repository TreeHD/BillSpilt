# BillSpilt 環境變數設定指南

完整列出每個變數的用途、取得方式、設定指令。分成 **Workers Secrets**（後端機密）、**Workers Vars**（後端非機密）、**Pages Build Vars**（前端建置時注入）、**LINE Console**（不是程式碼但要設定的）。

---

## A. Workers Secrets（後端機密 — `wrangler secret put`）

這些不會寫進 `wrangler.toml`，只透過 `wrangler secret put NAME` 設置（會在 prompt 後輸入值）。本機開發可放在 `apps/api/.dev.vars`。

| 變數名稱 | 用途 | 取得方式 |
|---|---|---|
| `SESSION_SECRET` | 簽 / 驗證 session JWT cookie 的 HMAC 金鑰 | 自己產：`openssl rand -hex 32` |
| `LINE_LOGIN_CHANNEL_ID` | LINE Login channel 的 Channel ID（也是 LIFF 的 client_id，因為 LIFF 綁在 Login channel 下） | LINE Developers Console → Login channel → Basic settings → Channel ID |
| `LINE_LOGIN_CHANNEL_SECRET` | 換 token 時用的 secret | LINE Developers Console → Login channel → Basic settings → Channel secret |
| `LIFF_ID` | LIFF App 的識別碼，型如 `1234567890-AbCdEfGh` | LINE Developers Console → Login channel → LIFF tab → 對應 LIFF app 的 LIFF ID |
| `LINE_BOT_CHANNEL_SECRET` | 驗證 Messaging API webhook 的 `X-Line-Signature` | LINE Developers Console → Messaging API channel → Basic settings → Channel secret |
| `LINE_BOT_ACCESS_TOKEN` | 呼叫 Messaging API（reply / push / get content）的 long-lived token | LINE Developers Console → Messaging API channel → Messaging API tab → Channel access token (long-lived) → Issue |
| `GEMINI_API_KEY` | Gemini API key（V2 收據解析） | https://aistudio.google.com → Get API key |

**設定指令範例：**
```sh
cd apps/api
wrangler secret put SESSION_SECRET
wrangler secret put LINE_LOGIN_CHANNEL_ID
wrangler secret put LINE_LOGIN_CHANNEL_SECRET
wrangler secret put LIFF_ID
wrangler secret put LINE_BOT_CHANNEL_SECRET
wrangler secret put LINE_BOT_ACCESS_TOKEN
wrangler secret put GEMINI_API_KEY
```

---

## B. Workers Vars（非機密 — 已寫在 `apps/api/wrangler.toml`，要按 prod 改）

```toml
[vars]
APP_ORIGIN = "http://localhost:5173"
LINE_LOGIN_REDIRECT_URI = "http://localhost:8787/api/auth/line/callback"
```

| 變數 | 用途 | prod 該填 |
|---|---|---|
| `APP_ORIGIN` | CORS 白名單；callback 回前端時的 base origin | `https://billspilt.pages.dev`（或自訂網域） |
| `LINE_LOGIN_REDIRECT_URI` | LINE Login callback 的完整 URL，必須跟 LINE Console 設的 Callback URL **完全一致** | `https://api.billspilt.workers.dev/api/auth/line/callback` |

也可以用 `[env.production]` 區塊：
```toml
[env.production.vars]
APP_ORIGIN = "https://billspilt.pages.dev"
LINE_LOGIN_REDIRECT_URI = "https://billspilt-api.YOUR_SUBDOMAIN.workers.dev/api/auth/line/callback"
```

---

## C. Pages Build Vars（前端建置時注入）

Cloudflare Pages 設定 → Settings → Environment variables → Production。以 `VITE_` 開頭才會被 Vite 打進 bundle。

| 變數 | 用途 | 範例 |
|---|---|---|
| `VITE_API_BASE_URL` | 前端 API 呼叫的 base URL；同 origin 部署可留空 | `https://billspilt-api.YOUR_SUBDOMAIN.workers.dev` |
| `VITE_LIFF_ID` | LIFF SDK 初始化用 | `1234567890-AbCdEfGh` |

CI workflow 已用 `vars.VITE_API_BASE_URL` / `vars.VITE_LIFF_ID`，在 GitHub repo Variables 設好就行。

---

## D. CI（GitHub Actions Secrets / Variables）

repo → Settings → Secrets and variables → Actions：

**Secrets：**
| 名稱 | 取得方式 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | dash.cloudflare.com → My Profile → API Tokens → Create Token → "Edit Cloudflare Workers" template，但要再加上 D1 / R2 / Pages 的 Edit 權限 |
| `CLOUDFLARE_ACCOUNT_ID` | dash.cloudflare.com 任一頁面右側 sidebar |

**Variables：**
| 名稱 | 範例 |
|---|---|
| `VITE_API_BASE_URL` | `https://billspilt-api.YOUR_SUBDOMAIN.workers.dev` |
| `VITE_LIFF_ID` | `1234567890-AbCdEfGh` |

---

## E. LINE Developers Console（不是環境變數但要設定）

### 1. Provider（先建一個 Provider，下面三個 channel 都掛在同一 Provider 底下）

### 2. LINE Login channel
- App types：`Web app`
- Callback URL：`https://api.billspilt.workers.dev/api/auth/line/callback`（一定要等於 `LINE_LOGIN_REDIRECT_URI`）
- 開啟 OpenID Connect、scope 包含 `profile openid`

### 3. LIFF App（建在上面那個 Login channel 裡的 LIFF tab）
- Endpoint URL：`https://billspilt.pages.dev/liff/entry`
- Size：`Full`
- Scopes：`profile openid`
- 拿到的 LIFF ID 就是上面 `LIFF_ID` / `VITE_LIFF_ID`

### 4. Messaging API channel（單獨一個 channel）
- Webhook URL：`https://api.billspilt.workers.dev/api/line/webhook`
- 「Use webhook」開啟
- 「Auto-reply messages」**關閉**（不然 LINE 自帶機器人會搶話）
- 「Greeting messages」可選，建議放 LIFF 連結

---

## F. 本機開發

`apps/api/.dev.vars`（被 `.gitignore` 排除，自己建）：
```
SESSION_SECRET=dev-only-secret-please-replace
LINE_LOGIN_CHANNEL_ID=12345...
LINE_LOGIN_CHANNEL_SECRET=...
LIFF_ID=12345...-...
LINE_BOT_CHANNEL_SECRET=...
LINE_BOT_ACCESS_TOKEN=...
GEMINI_API_KEY=...
```

開發要用 LINE webhook，請在另一個 terminal 跑 cloudflared：
```sh
cloudflared tunnel --url http://localhost:8787
```
把產生的 `https://*.trycloudflare.com/api/line/webhook` 設到 LINE Messaging channel 的 webhook URL。

`apps/web/.env.local`：
```
VITE_API_BASE_URL=
VITE_LIFF_ID=12345...-...
```
（`VITE_API_BASE_URL` 留空，Vite dev server 已經用 proxy 把 `/api/*` 轉到 `localhost:8787`。）

---

## G. 第一次部署前的準備指令

```sh
# 1. 建 D1 database
wrangler d1 create billspilt
# → 把回傳的 database_id 填回 apps/api/wrangler.toml

# 2. 建 R2 bucket
wrangler r2 bucket create billspilt-receipts

# 3. 上 secret（見 A）
cd apps/api
for s in SESSION_SECRET LINE_LOGIN_CHANNEL_ID LINE_LOGIN_CHANNEL_SECRET LIFF_ID \
         LINE_BOT_CHANNEL_SECRET LINE_BOT_ACCESS_TOKEN GEMINI_API_KEY; do
  wrangler secret put "$s"
done

# 4. 跑 D1 migration
pnpm db:migrate:remote

# 5. 部署
pnpm deploy:api
pnpm deploy:web

# 6. 把 prod URL 填回 LINE Console（callback / webhook / LIFF endpoint）
```
