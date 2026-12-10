# Agent Demo Frontend

Nền tảng phát triển: React + TypeScript + Vite, dùng npm và Oxlint.
Hiện chỉ có trang khởi đầu; chưa triển khai chat, task, notification hoặc streaming.

## Chạy development

Yêu cầu Node.js 24 LTS và npm. Dependencies được khóa trong `package-lock.json`.

```powershell
cd D:\Work\AgentBuild\Agent\AgentDemo\Frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Mở http://localhost:5173. Nếu đã có `.env.local`, giữ cấu hình hiện tại thay vì chép đè.

Chạy backend bằng profile **https** trong Visual Studio, hoặc trong terminal khác:

```powershell
cd D:\Work\AgentBuild\Agent\AgentDemo\Backend\AgentApi\AgentApi
dotnet run --launch-profile https
```

## Kết nối API

Luồng dự kiến: browser → Vite `/api/...` → ASP.NET Core → Ollama local.
Frontend không gọi thẳng Ollama. Cấu hình model và logic điều phối thuộc backend.

- `BACKEND_PROXY_TARGET`: mặc định `https://localhost:7101`, khớp `launchSettings.json`.
- `VITE_API_BASE_URL`: mặc định `/api`.
- `VITE_API_TIMEOUT_MS`: mặc định 360000 ms cho model chạy CPU.
- Khởi động lại Vite khi đổi `.env.local`.
- Mọi biến có tiền tố `VITE_` được đưa ra browser: không đặt secrets vào đó.

Proxy giữ nguyên đường dẫn `/api/...`. Chỉ trong development, proxy bỏ kiểm tra
chứng chỉ backend để dùng chứng chỉ ASP.NET local. Khi triển khai, cấu hình
reverse proxy cùng origin hoặc backend URL và CORS phù hợp, dùng TLS hợp lệ.

Client JSON tại `src/lib/api.ts` hỗ trợ HTTP errors, timeout và hủy request:

```ts
import { requestJson } from './lib/api'

// Ví dụ sau khi backend đã triển khai GET /api/tasks và định nghĩa TaskDto:
// const tasks = await requestJson<TaskDto[]>('/tasks', { signal })
// POST: truyền method: 'POST' và body là object JSON.
```

Backend hiện chỉ có template mặc định, chưa có `/api/chat` hoặc `/api/tasks`.
Chưa thể chat thật trước khi backend bổ sung endpoint và thống nhất DTO.
SignalR và thư viện UI/state có thể bổ sung khi phát triển các tính năng tương ứng.

## Kiểm tra trong quá trình phát triển

```powershell
npm run typecheck
npm run lint
```

`npm run build` và `npm run preview` có sẵn từ template nhưng chưa cần chạy ở giai đoạn này.
