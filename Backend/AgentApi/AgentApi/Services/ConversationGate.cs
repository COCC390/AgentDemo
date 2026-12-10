using System.Collections.Concurrent;

namespace AgentApi.Services;

// One backend process for this local MVP. The DB unique index also guards ordering.
public sealed class ConversationGate
{
    private readonly ConcurrentDictionary<long, byte> active = new();

    public IDisposable Enter(long conversationId)
    {
        if (!active.TryAdd(conversationId, 0))
            throw new ChatApiException(409, "Cuộc trò chuyện đang xử lý một tin nhắn. Hãy chờ hoàn tất.");
        return new Lease(() => active.TryRemove(conversationId, out _));
    }

    private sealed class Lease(Action release) : IDisposable
    {
        private Action? releaseAction = release;
        public void Dispose() => Interlocked.Exchange(ref releaseAction, null)?.Invoke();
    }
}
