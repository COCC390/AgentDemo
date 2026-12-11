# AgentSpace — React chat frontend

React + TypeScript + Vite. Node.js runs the development/build tools;
ASP.NET Core is the backend. All assets are served locally.

## Features

- Conversation list ordered by latest activity, with pagination and reload.
- New conversation created on first send; title comes from the first line of that message.
- Stored chat history, including pagination beyond 100 messages.
- Markdown, code blocks, tables and answer copying; raw HTML is not executed.
- Send with Enter; insert a newline with Shift+Enter.
- Pending indicator with elapsed time for local inference.
- Recover persisted history after HTTP failures, then retry the last unanswered message.
- Switch conversations while inference runs without mixing their messages.
- Responsive sidebar for mobile.

The app waits for the complete answer; the backend does not stream tokens yet.
There is no task scheduler or tool execution UI in this version.

## Run locally

Requirements: Node.js 24 LTS/npm, the ASP.NET backend, PostgreSQL container and Ollama.
The model `qwen3:4b` must already be downloaded. Opening Ollama is enough;
no interactive `ollama run` session is required.

Start backend with the **https** profile in Visual Studio, or:

```powershell
cd D:\Work\AgentBuild\Agent\AgentDemo\Backend\AgentApi\AgentApi
dotnet run --launch-profile https
```

Then start the frontend in another terminal:

```powershell
cd D:\Work\AgentBuild\Agent\AgentDemo\Frontend
npm ci
# First setup only; do not overwrite an existing .env.local:
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:5173. Select a conversation to read its history, or choose
**Cuộc trò chuyện mới**, enter a message and send. The conversation is saved on first send.

## API configuration

The browser sends requests to `/api`; Vite proxies them to ASP.NET Core.
Only the backend calls Ollama. Credentials must remain on the backend.

| Variable in .env.local | Default | Purpose |
| --- | --- | --- |
| BACKEND_PROXY_TARGET | https://localhost:7101 | Development API target |
| VITE_API_BASE_URL | /api | Browser API prefix |
| VITE_API_TIMEOUT_MS | 360000 | Request timeout for CPU inference |

Restart Vite after changing environment variables. All `VITE_` variables are public
browser configuration; never put keys/passwords in them.

Development proxy skips certificate validation for the local ASP.NET certificate.
For deployment, use a valid TLS certificate and a same-origin reverse proxy, or
configure the deployed API URL and appropriate backend CORS.

## Errors and retry

After an error, the UI re-reads persisted history before enabling another action.
If the final message is an unanswered user message, the composer is disabled and
**Thử lại** calls the backend retry endpoint. It does not send another copy of the user message.
If history cannot be loaded, reload it before sending or retrying.
Do not automatically repeat POST requests.

The current UI allows one inference request at a time. You can still browse other
conversations. Reloading the browser loses the pending animation, but persisted
history remains available; an active backend request can temporarily reject retry with 409.

Context is bounded by the backend. A notice appears when older turns were omitted
from the current model request; their contents remain in PostgreSQL.

## Development checks

```powershell
npm run typecheck
npm run lint
npm run test:e2e
```

The browser tests use installed Microsoft Edge on Windows and mock API responses,
without modifying PostgreSQL or calling the model. On other systems, install the
Playwright Chromium browser with `npx playwright install chromium`.
The browser channel can be overridden with `PLAYWRIGHT_CHANNEL`.

An optional read-only test checks the real API and PostgreSQL through Vite:

```powershell
# Run with backend and PostgreSQL available.
$env:LIVE_API_TESTS = '1'
npm run test:e2e
Remove-Item Env:LIVE_API_TESTS
```

Screenshots/traces in `test-results` and `playwright-report` are ignored by Git.
Production scripts `npm run build` and `npm run preview` remain available.
