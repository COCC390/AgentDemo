using AgentApi.Datas;
using AgentApi.Models;
using AgentApi.Options;
using AgentApi.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace AgentApi.Tests;

public sealed class ConversationServiceTests
{
    private static AppDbContext Database() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static ConversationService Service(AppDbContext db, IOllamaChatService model, ConversationGate? gate = null)
    {
        var options = Microsoft.Extensions.Options.Options.Create(new OllamaOptions());
        return new(db, model, new ChatContextBuilder(options), gate ?? new(), options);
    }

    [Fact]
    public async Task SendsStoredHistoryInOrderAndIsolatesOtherConversations()
    {
        await using var db = Database();
        db.Conversations.AddRange(new ConversationData { Id = 1 }, new ConversationData { Id = 2 });
        db.MessageDatas.AddRange(
            new MessageData { ConversationId = 1, Sequence = 1, Role = Role.User, Message = "Tôi tên Khánh" },
            new MessageData { ConversationId = 1, Sequence = 2, Role = Role.Assistant, Message = "Chào Khánh" },
            new MessageData { ConversationId = 2, Sequence = 1, Role = Role.User, Message = "Không được gửi" });
        await db.SaveChangesAsync();
        var before = (await db.Conversations.FindAsync(1L))!.UpdatedAt;
        var fake = new FakeModel(_ => Task.FromResult("Bạn tên Khánh"));
        var result = await Service(db, fake).SendAsync(1, "Tôi tên gì?", default);

        Assert.Equal(["system", "user", "assistant", "user"], fake.Messages!.Select(m => m.Role));
        Assert.Equal(["Tôi tên Khánh", "Chào Khánh", "Tôi tên gì?"], fake.Messages!.Skip(1).Select(m => m.Content));
        Assert.Equal(3, result.UserMessage.Sequence);
        Assert.Equal(4, result.AssistantMessage.Sequence);
        Assert.Equal("assistant", result.AssistantMessage.Role);
        Assert.Equal(4, await db.MessageDatas.CountAsync(m => m.ConversationId == 1));
        Assert.True((await db.Conversations.FindAsync(1L))!.UpdatedAt >= before);
    }

    [Fact]
    public async Task FailurePersistsUserAndRetryDoesNotDuplicateIt()
    {
        await using var db = Database();
        db.Conversations.Add(new ConversationData { Id = 1 });
        await db.SaveChangesAsync();
        var failing = Service(db, new FakeModel(_ => throw new ChatApiException(504, "Timeout")));
        var error = await Assert.ThrowsAsync<ChatApiException>(() => failing.SendAsync(1, "Xin chào", default));
        Assert.Equal(504, error.StatusCode);
        var pending = Assert.Single(await db.MessageDatas.ToListAsync());
        var blocked = await Assert.ThrowsAsync<ChatApiException>(() => failing.SendAsync(1, "Tin khác", default));
        Assert.Equal(409, blocked.StatusCode);

        var success = Service(db, new FakeModel(_ => Task.FromResult("Chào bạn")));
        await success.RetryAsync(1, pending.Id, default);
        Assert.Equal(2, await db.MessageDatas.CountAsync());
        Assert.Equal(1, await db.MessageDatas.CountAsync(m => m.Role == Role.User));
        var repeated = await Assert.ThrowsAsync<ChatApiException>(() => success.RetryAsync(1, pending.Id, default));
        Assert.Equal(409, repeated.StatusCode);
    }

    [Fact]
    public async Task RejectsConcurrentSendAndReleasesGateAfterCompletion()
    {
        await using var db = Database();
        db.Conversations.Add(new ConversationData { Id = 1 });
        await db.SaveChangesAsync();
        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var answer = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        var service = Service(db, new FakeModel(_ => { entered.SetResult(); return answer.Task; }));
        var first = service.SendAsync(1, "Chào", default);
        await entered.Task.WaitAsync(TimeSpan.FromSeconds(10));
        try
        {
            var error = await Assert.ThrowsAsync<ChatApiException>(() => service.SendAsync(1, "Chào nữa", default));
            Assert.Equal(409, error.StatusCode);
        }
        finally { answer.TrySetResult("Chào bạn"); }
        await first;
        Assert.Equal(2, await db.MessageDatas.CountAsync());
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task RejectsBlankMessagesWithoutPersisting(string text)
    {
        await using var db = Database();
        var fake = new FakeModel(_ => throw new Exception("Must not call model"));
        var error = await Assert.ThrowsAsync<ChatApiException>(() => Service(db, fake).SendAsync(1, text, default));
        Assert.Equal(400, error.StatusCode);
        Assert.Empty(await db.MessageDatas.ToListAsync());
    }

    [Fact]
    public async Task RejectsMissingConversation()
    {
        await using var db = Database();
        var error = await Assert.ThrowsAsync<ChatApiException>(() =>
            Service(db, new FakeModel(_ => Task.FromResult("unused"))).SendAsync(99, "Chào", default));
        Assert.Equal(404, error.StatusCode);
    }

    private sealed class FakeModel(Func<IReadOnlyList<OllamaMessage>, Task<string>> action) : IOllamaChatService
    {
        public IReadOnlyList<OllamaMessage>? Messages { get; private set; }
        public Task<string> ChatAsync(IReadOnlyList<OllamaMessage> messages, CancellationToken cancellationToken)
        {
            Messages = messages;
            return action(messages);
        }
    }
}
