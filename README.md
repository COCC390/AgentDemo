// Chuẩn bị
Tải Ollama từ trang chủ https://ollama.com/download
Cài Model muốn sử dụng cho Agent

// Database
Cài Docker -> tải image PostgreSQL -> tạo container mới
Khởi tạo các biến môi trường:

"POSTGRES_USER"
"POSTGRES_PASSWORD"
"POSTGRES_DB"

// Pull project
- Connection string DB
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=[Port đã tạo ở trên];Database=[Db đã tạo ở trên];Username=[User name đã tạo ở trên];Password=[MAT_KHAU_CUA_BAN]"

- Migration
dotnet tool restore
$env:ASPNETCORE_ENVIRONMENT = 'Development'
dotnet ef database update --project Backend/AgentApi/AgentApi

- Chạy backend:
dotnet run --project Backend/AgentApi/AgentApi --launch-profile https

- Chạy giao diện người dùng
npm dev run 
