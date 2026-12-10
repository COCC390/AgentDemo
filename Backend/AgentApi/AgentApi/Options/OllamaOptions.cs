using System.ComponentModel.DataAnnotations;

namespace AgentApi.Options;

public sealed class OllamaOptions
{
    public const string SectionName = "Ollama";

    [Required, Url]
    public string BaseUrl { get; set; } = "http://localhost:11434/";
    [Required]
    public string Model { get; set; } = "qwen3:4b";
    [Required, MaxLength(2000)]
    public string SystemPrompt { get; set; } =
        "Bạn là trợ lý cá nhân. Dùng lịch sử hội thoại được cung cấp để trả lời. Trả lời ngắn gọn bằng tiếng Việt.";
    [Range(1, 600)]
    public int TimeoutSeconds { get; set; } = 300;
    [Range(2048, 32768)]
    public int ContextLength { get; set; } = 4096;
    [Range(128, 8192)]
    public int MaxOutputTokens { get; set; } = 1536;
    [Range(2, 100)]
    public int MaxHistoryMessages { get; set; } = 20;
    public bool Think { get; set; } = true;
}
