using System.Text.Json;
using System.Text.Json.Serialization;
using AgentApi.Options;
using Microsoft.Extensions.Options;

namespace AgentApi.Services;

public interface IOllamaChatService
{
    Task<string> ChatAsync(IReadOnlyList<OllamaMessage> messages, CancellationToken cancellationToken);
}

public sealed class OllamaChatService(HttpClient client, IOptions<OllamaOptions> options)
    : IOllamaChatService
{
    public async Task<string> ChatAsync(
        IReadOnlyList<OllamaMessage> messages, CancellationToken cancellationToken)
    {
        var settings = options.Value;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(settings.TimeoutSeconds));
        try
        {
            using var response = await client.PostAsJsonAsync("api/chat", new
            {
                model = settings.Model,
                messages = messages.Select(m => new { role = m.Role, content = m.Content }),
                stream = false,
                think = settings.Think,
                options = new { num_ctx = settings.ContextLength, num_predict = settings.MaxOutputTokens }
            }, timeout.Token);

            if (!response.IsSuccessStatusCode)
                throw new ChatApiException(502,
                    $"Ollama trả HTTP {(int)response.StatusCode}. Kiểm tra dịch vụ và model '{settings.Model}'.");

            var result = await response.Content.ReadFromJsonAsync<OllamaResponse>(timeout.Token);
            if (result is null || !result.Done || !string.IsNullOrEmpty(result.Error))
                throw new ChatApiException(502, "Ollama trả kết quả không hợp lệ.");
            if (result.DoneReason == "length")
                throw new ChatApiException(502,
                    "Model đã hết giới hạn token trước khi hoàn tất. Thử câu hỏi ngắn hơn hoặc tăng MaxOutputTokens.");
            if (result.Message?.Role != "assistant" || string.IsNullOrWhiteSpace(result.Message.Content))
                throw new ChatApiException(502, "Model chưa trả lời nội dung cuối. Có thể cần tăng giới hạn output cho thinking.");

            // Persist only the final answer, never the separate thinking trace.
            return result.Message.Content.Trim();
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new ChatApiException(504, "Ollama phản hồi quá lâu. Tin nhắn đã lưu; bạn có thể thử lại.");
        }
        catch (HttpRequestException)
        {
            throw new ChatApiException(502, "Không kết nối được Ollama. Hãy kiểm tra Ollama tại localhost:11434.");
        }
        catch (JsonException)
        {
            throw new ChatApiException(502, "Ollama trả dữ liệu không đúng định dạng JSON.");
        }
    }

    private sealed class OllamaResponse
    {
        public bool Done { get; set; }
        [JsonPropertyName("done_reason")]
        public string? DoneReason { get; set; }
        public string? Error { get; set; }
        public OllamaResponseMessage? Message { get; set; }
    }

    private sealed class OllamaResponseMessage
    {
        public string? Role { get; set; }
        public string? Content { get; set; }
    }
}
