using AgentApi.Models;
using AgentApi.Options;
using AgentApi.Services;
using Microsoft.Extensions.Options;

namespace AgentApi.Tests;

public sealed class ChatContextBuilderTests
{
    [Fact]
    public void DropsWholeOlderTurnsAndKeepsNewestInOrder()
    {
        var builder = new ChatContextBuilder(Microsoft.Extensions.Options.Options.Create(new OllamaOptions
        {
            SystemPrompt = "Be brief", ContextLength = 2048, MaxOutputTokens = 1024
        }));
        var result = builder.Build([
            new() { Role = Role.User, Message = new string('a', 700) },
            new() { Role = Role.Assistant, Message = new string('b', 700) },
            new() { Role = Role.User, Message = "Tên tôi là Khánh" },
            new() { Role = Role.Assistant, Message = "Đã rõ" }
        ], "Tôi tên gì?", false);
        Assert.True(result.HistoryTruncated);
        Assert.Equal(["system", "user", "assistant", "user"], result.Messages.Select(m => m.Role));
        Assert.Equal("Tên tôi là Khánh", result.Messages[1].Content);
    }

    [Fact]
    public void RejectsOversizedCurrentMessage()
    {
        var builder = new ChatContextBuilder(Microsoft.Extensions.Options.Options.Create(new OllamaOptions()));
        Assert.Equal(400, Assert.Throws<ChatApiException>(() =>
            builder.Build([], new string('a', 4000), false)).StatusCode);
    }

    [Fact]
    public void GateCanBeReusedAfterDisposal()
    {
        var gate = new ConversationGate();
        var lease = gate.Enter(1);
        Assert.Equal(409, Assert.Throws<ChatApiException>(() => gate.Enter(1)).StatusCode);
        using var other = gate.Enter(2);
        lease.Dispose();
        lease.Dispose();
        using var next = gate.Enter(1);
    }
}
