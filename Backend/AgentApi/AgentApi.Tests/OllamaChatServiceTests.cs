using System.Net;
using System.Text;
using System.Text.Json;
using AgentApi.Options;
using AgentApi.Services;

namespace AgentApi.Tests;

public sealed class OllamaChatServiceTests
{
    [Fact]
    public async Task SendsNonStreamingHistoryAndReturnsOnlyFinalContent()
    {
        using var handler = new Handler(async (request, ct) =>
        {
            Assert.Equal("/api/chat", request.RequestUri!.AbsolutePath);
            using var body = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(ct));
            Assert.Equal("qwen3:4b", body.RootElement.GetProperty("model").GetString());
            Assert.False(body.RootElement.GetProperty("stream").GetBoolean());
            Assert.Equal(2, body.RootElement.GetProperty("messages").GetArrayLength());
            return Json("""{"done":true,"done_reason":"stop","message":{"role":"assistant","content":"Chào bạn","thinking":"Do not persist"}}""");
        });
        using var client = new HttpClient(handler) { BaseAddress = new Uri("http://localhost:11434/") };
        var service = new OllamaChatService(client, Microsoft.Extensions.Options.Options.Create(new OllamaOptions()));
        Assert.Equal("Chào bạn", await service.ChatAsync([
            new("system", "Be brief"), new("user", "Chào")], default));
    }

    [Theory]
    [InlineData("""{"done":true,"done_reason":"length","message":{"role":"assistant","content":"partial"}}""")]
    [InlineData("""{"done":true,"message":{"role":"assistant","content":"","thinking":"unfinished"}}""")]
    [InlineData("not json")]
    public async Task RejectsIncompleteOrMalformedAnswer(string response)
    {
        using var handler = new Handler((_, _) => Task.FromResult(Json(response)));
        using var client = new HttpClient(handler) { BaseAddress = new Uri("http://localhost:11434/") };
        var service = new OllamaChatService(client, Microsoft.Extensions.Options.Options.Create(new OllamaOptions()));
        var error = await Assert.ThrowsAsync<ChatApiException>(() => service.ChatAsync([new("user", "Hi")], default));
        Assert.Equal(502, error.StatusCode);
    }

    [Fact]
    public async Task MapsUnavailableModelToBadGateway()
    {
        using var handler = new Handler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound)));
        using var client = new HttpClient(handler) { BaseAddress = new Uri("http://localhost:11434/") };
        var service = new OllamaChatService(client, Microsoft.Extensions.Options.Options.Create(new OllamaOptions()));
        Assert.Equal(502, (await Assert.ThrowsAsync<ChatApiException>(() =>
            service.ChatAsync([new("user", "Hi")], default))).StatusCode);
    }

    [Fact]
    public async Task CallerCancellationIsNotReportedAsModelTimeout()
    {
        using var handler = new Handler((_, ct) => Task.FromCanceled<HttpResponseMessage>(ct));
        using var client = new HttpClient(handler) { BaseAddress = new Uri("http://localhost:11434/") };
        var service = new OllamaChatService(client, Microsoft.Extensions.Options.Options.Create(new OllamaOptions()));
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            service.ChatAsync([new("user", "Hi")], cts.Token));
    }

    private static HttpResponseMessage Json(string content) => new(HttpStatusCode.OK)
    { Content = new StringContent(content, Encoding.UTF8, "application/json") };

    private sealed class Handler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> send)
        : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            send(request, ct);
    }
}
