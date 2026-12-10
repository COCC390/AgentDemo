# Local chat API

ASP.NET Core API → PostgreSQL (chat history) + Ollama (inference).
This MVP runs one backend process on your own computer. It has no authentication;
keep it on localhost. Scheduler, tools, notifications and streaming are future work.

## Run

Requirements: .NET 9 SDK, PostgreSQL, Ollama with `qwen3:4b` downloaded.
The Docker database in the current setup is `AgentDB`, exposed on localhost:15432.

From `Backend/AgentApi/AgentApi`, configure your own connection string using User Secrets:

```powershell
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=15432;Database=agent_db;Username=YOUR_USER;Password=YOUR_PASSWORD"
dotnet run --launch-profile https
```

Do not commit real credentials. The existing local connection is already configured.
API: `https://localhost:7101`; Swagger UI: `/swagger`; OpenAPI: `/openapi/v1.json` in Development.
Visual Studio opens Swagger automatically with the HTTP/HTTPS launch profiles.
Expand an endpoint, choose **Try it out**, enter the body/IDs, then **Execute**.
Create a conversation first and use its returned ID when sending messages.
The frontend Vite proxy already forwards `/api` to this HTTPS endpoint.

For a fresh database, from the repository root:

```powershell
dotnet tool restore
$env:ASPNETCORE_ENVIRONMENT = 'Development'
dotnet ef database update --project Backend/AgentApi/AgentApi
```

## Endpoints

| Method | Path | Body / purpose |
| --- | --- | --- |
| POST | `/api/conversations` | `{ "title": "Học C#" }` or `{}` |
| GET | `/api/conversations?skip=0&take=20` | Latest activity first; max take 100 |
| GET | `/api/conversations/{id}` | Conversation metadata |
| GET | `/api/conversations/{id}/messages?afterSequence=0&take=100` | Messages in sequence order; max take 100 |
| POST | `/api/conversations/{id}/messages` | `{ "message": "Mình tên Khánh" }` |
| POST | `/api/conversations/{id}/messages/{messageId}/retry` | Retry the last unanswered user message; no body |

Sending returns HTTP 201 with `{ userMessage, assistantMessage, historyTruncated }`.
Message roles in API responses are strings: `user` and `assistant`.
Entities are not exposed directly. Timestamps represent UTC instants.

Test requests are provided in `AgentApi/AgentApi.http`. Replace the conversation
and message IDs with IDs from the responses. The app does not perform migrations on startup.

## Persistence, retry and context

1. Validate the request and load the conversation.
2. Build context from stored messages in `Sequence` order, plus system prompt and new user message.
3. Save the user message and update conversation activity in one SaveChanges call.
4. Call Ollama without holding a database transaction open.
5. Save only the final assistant content and update activity again.

If the model fails, times out or the client disconnects, the saved user message stays
in the database. Read history to get its ID, then retry that message. New sends to a
conversation with an unanswered last user message return 409. A retry cannot regenerate
an already answered message. If a response is lost, read history before retrying.

Only one send/retry per conversation can run at a time in this backend process.
Different conversations are separate. The unique `(ConversationId, Sequence)` index
also guards ordering in the database. Multiple backend processes require a distributed
lock; that deployment is outside this MVP. Do not auto-retry POST requests on the client.

All history is stored in PostgreSQL; no chat-history cache is required. Only recent,
complete user/assistant turns are sent to Ollama. `historyTruncated` reports that older
turns were omitted. This is bounded conversational memory, not unlimited recall.

The context budget uses UTF-8 bytes as a conservative estimate, not a Qwen tokenizer,
and reserves output/template space. Oversized current messages return 400 before saving.
There is no summarization or vector database. Messages containing only whitespace are rejected.

## Model settings

`AgentApi/appsettings.json`, section `Ollama`:

- BaseUrl: `http://localhost:11434/`
- Model: `qwen3:4b`
- ContextLength: 4096
- MaxOutputTokens: 1536 (includes thinking)
- MaxHistoryMessages: 20, rounded down to complete pairs
- TimeoutSeconds: 300 (frontend timeout is currently 360 seconds)
- Think: true
- SystemPrompt: Vietnamese personal assistant, concise replies

Ollama controls the model's actual thinking capabilities. The installed tag may not
honor `Think=false`. Empty, malformed or token-truncated responses are not stored as
completed answers. For CPU latency, keep prompts short. If increasing backend timeout,
also update frontend request and Vite proxy timeouts.

HTTP errors: 400 validation/context, 404 missing conversation, 409 busy/pending/order
conflict, 502 Ollama unavailable or invalid/incomplete reply, 504 model timeout.
Errors use ProblemDetails; the response includes a trace ID for correlating server logs.

## Verify

From repository root:

```powershell
dotnet test Backend/AgentApi/AgentApi.Tests
```

Tests use fake model responses and EF InMemory to exercise context, persistence,
retry, concurrency, cancellation and upstream errors; they do not call your model
or modify your PostgreSQL data. PostgreSQL and real-model smoke testing is separate.

Manual context test: create a conversation, introduce a name/code, ask for it on the
next turn, restart the API and continue the same conversation. A new conversation
must not receive the previous conversation's history.
