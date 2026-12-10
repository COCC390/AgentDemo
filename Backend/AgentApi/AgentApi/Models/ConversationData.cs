namespace AgentApi.Models
{
    public class ConversationData
    {
        public long Id { get; set; }
        public string Title { get; set; } = "Cuộc trò chuyện mới";
        public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
        // The chat service must update this when a message is saved.
        public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

        public List<MessageData> MessageDatas { get; set; } = new List<MessageData>();
    }

    public class MessageData
    {
        public long Id { get; set; }
        public long ConversationId { get; set; }
        public Role Role { get; set; }
        public string Message { get; set; } = String.Empty;
        public int Sequence { get; set; }
        public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    }

    public enum Role
    {
        User, Assistant
    }
}
