using System.ComponentModel.DataAnnotations;
using AgentApi.Models;

namespace AgentApi.Contracts;

public sealed class CreateConversationRequest
{
    [StringLength(200, MinimumLength = 1)]
    public string? Title { get; set; }
}

public sealed class SendMessageRequest
{
    [Required, StringLength(4000, MinimumLength = 1)]
    public string Message { get; set; } = "";
}

public sealed record ConversationResponse(
    long Id, string Title, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public sealed record MessageResponse(
    long Id, long ConversationId, string Role, string Message, int Sequence, DateTimeOffset CreatedAt)
{
    public static MessageResponse From(MessageData message) => new(
        message.Id, message.ConversationId,
        message.Role == Models.Role.User ? "user" : "assistant",
        message.Message, message.Sequence, message.CreatedAt);
}

public sealed record ChatResponse(
    MessageResponse UserMessage, MessageResponse AssistantMessage, bool HistoryTruncated);
