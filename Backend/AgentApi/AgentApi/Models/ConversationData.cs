namespace AgentApi.Models
{
    public class ConversationData
    {
        public long Id { get; set; }    
    
        public List<MessageData> MessageDatas { get; set; } = new List<MessageData>();
    }

    public class MessageData
    {
        public long Id { get; set; }
        public long ConversationId { get; set; }
        public Role Role { get; set; }
        public string Message { get; set; } = String.Empty;
        public int Sequence { get; set; }
    }

    public enum Role
    {
        User, Assistant
    }
}
