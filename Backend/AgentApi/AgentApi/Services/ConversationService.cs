using AgentApi.Contracts;
using AgentApi.Datas;
using AgentApi.Models;
using AgentApi.Options;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;

namespace AgentApi.Services;

public sealed class ConversationService(
    AppDbContext db, IOllamaChatService ollama, ChatContextBuilder contextBuilder,
    ConversationGate gate, IOptions<OllamaOptions> options)
{
    public async Task<ChatResponse> SendAsync(long conversationId, string text, CancellationToken ct)
    {
        using var lease = gate.Enter(conversationId);
        if (string.IsNullOrWhiteSpace(text) || text.Length > 4000)
            throw new ChatApiException(400, "Nội dung phải có từ 1 đến 4000 ký tự, không được chỉ chứa khoảng trắng.");

        var conversation = await GetConversationAsync(conversationId, ct);
        var last = await LastMessageAsync(conversationId, ct);
        if (last?.Role == Role.User)
            throw new ChatApiException(409,
                $"Tin nhắn {last.Id} chưa có câu trả lời. Hãy dùng API retry cho tin nhắn này.");

        var history = await LoadHistoryAsync(conversationId, last?.Sequence ?? 0, ct);
        var context = contextBuilder.Build(history, text.Trim(),
            last is not null && history.Count < last.Sequence);

        var now = DateTimeOffset.UtcNow;
        var user = new MessageData
        {
            ConversationId = conversationId, Role = Role.User, Message = text.Trim(),
            Sequence = (last?.Sequence ?? 0) + 1, CreatedAt = now
        };
        db.MessageDatas.Add(user);
        conversation.UpdatedAt = now;
        await SaveAsync(ct);
        return await CompleteAsync(conversation, user, context, ct);
    }

    public async Task<ChatResponse> RetryAsync(long conversationId, long messageId, CancellationToken ct)
    {
        using var lease = gate.Enter(conversationId);
        var conversation = await GetConversationAsync(conversationId, ct);
        var user = await LastMessageAsync(conversationId, ct);
        if (user is null || user.Id != messageId || user.Role != Role.User)
            throw new ChatApiException(409, "Chỉ có thể thử lại tin nhắn user cuối cùng chưa có câu trả lời.");

        var history = await LoadHistoryAsync(conversationId, user.Sequence - 1, ct);
        var context = contextBuilder.Build(history, user.Message, history.Count < user.Sequence - 1);
        return await CompleteAsync(conversation, user, context, ct);
    }

    private async Task<ChatResponse> CompleteAsync(
        ConversationData conversation, MessageData user, ChatContext context, CancellationToken ct)
    {
        // No database transaction is held while waiting for inference.
        var answer = await ollama.ChatAsync(context.Messages, ct);
        var now = DateTimeOffset.UtcNow;
        var assistant = new MessageData
        {
            ConversationId = conversation.Id, Role = Role.Assistant, Message = answer,
            Sequence = user.Sequence + 1, CreatedAt = now
        };
        db.MessageDatas.Add(assistant);
        conversation.UpdatedAt = now;
        await SaveAsync(ct);
        return new ChatResponse(MessageResponse.From(user), MessageResponse.From(assistant),
            context.HistoryTruncated);
    }

    private async Task<ConversationData> GetConversationAsync(long id, CancellationToken ct) =>
        await db.Conversations.SingleOrDefaultAsync(c => c.Id == id, ct)
        ?? throw new ChatApiException(404, "Cuộc trò chuyện không tồn tại.");

    private Task<MessageData?> LastMessageAsync(long id, CancellationToken ct) =>
        db.MessageDatas.AsNoTracking().Where(m => m.ConversationId == id)
            .OrderByDescending(m => m.Sequence).FirstOrDefaultAsync(ct);

    private async Task<List<MessageData>> LoadHistoryAsync(long id, int throughSequence, CancellationToken ct)
    {
        // Fetch an even number to keep complete turns.
        var count = options.Value.MaxHistoryMessages / 2 * 2;
        var history = await db.MessageDatas.AsNoTracking()
            .Where(m => m.ConversationId == id && m.Sequence <= throughSequence)
            .OrderByDescending(m => m.Sequence).Take(count).ToListAsync(ct);
        history.Reverse();
        return history;
    }

    private async Task SaveAsync(CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            throw new ChatApiException(409,
                "Không lưu được thay đổi cuộc trò chuyện. Hãy tải lại lịch sử trước khi gửi lại.");
        }
    }
}
