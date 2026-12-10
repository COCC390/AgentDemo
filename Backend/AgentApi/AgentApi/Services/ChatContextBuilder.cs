using System.Text;
using AgentApi.Models;
using AgentApi.Options;
using Microsoft.Extensions.Options;

namespace AgentApi.Services;

public sealed record OllamaMessage(string Role, string Content);
public sealed record ChatContext(IReadOnlyList<OllamaMessage> Messages, bool HistoryTruncated);

public sealed class ChatContextBuilder(IOptions<OllamaOptions> options)
{
    public ChatContext Build(IReadOnlyList<MessageData> history, string currentMessage, bool olderMessagesExist)
    {
        var settings = options.Value;
        // Conservative UTF-8 byte budget, not an exact Qwen tokenizer.
        // Reserve output tokens (including thinking) and template overhead.
        var budget = settings.ContextLength - settings.MaxOutputTokens - 256;
        var system = new OllamaMessage("system", settings.SystemPrompt);
        var current = new OllamaMessage("user", currentMessage);
        var used = Cost(system) + Cost(current);
        if (used > budget)
            throw new ChatApiException(400,
                "Tin nhắn quá dài cho context hiện tại. Hãy chia nhỏ nội dung.");

        var selected = new List<OllamaMessage>();
        var truncated = olderMessagesExist;
        // Add complete user/assistant turns, newest first, then restore chronology.
        for (var i = history.Count - 1; i >= 0;)
        {
            if (i < 1 || history[i].Role != Role.Assistant || history[i - 1].Role != Role.User)
            {
                truncated = true;
                break;
            }

            var user = new OllamaMessage("user", history[i - 1].Message);
            var assistant = new OllamaMessage("assistant", history[i].Message);
            var cost = Cost(user) + Cost(assistant);
            if (used + cost > budget)
            {
                truncated = true;
                break;
            }
            selected.Insert(0, assistant);
            selected.Insert(0, user);
            used += cost;
            i -= 2;
        }
        return new ChatContext([system, .. selected, current], truncated);
    }

    private static int Cost(OllamaMessage message) => Encoding.UTF8.GetByteCount(message.Content) + 32;
}
