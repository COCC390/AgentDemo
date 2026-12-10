using AgentApi.Contracts;
using AgentApi.Datas;
using AgentApi.Models;
using AgentApi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgentApi.Controllers;

[ApiController]
[Route("api/conversations")]
public sealed class ConversationsController(AppDbContext db, ConversationService chat) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<ConversationResponse>> Create(
        CreateConversationRequest request, CancellationToken ct)
    {
        if (request.Title is not null && string.IsNullOrWhiteSpace(request.Title))
            return Problem(statusCode: 400, detail: "Tên cuộc trò chuyện không được chỉ chứa khoảng trắng.");
        var now = DateTimeOffset.UtcNow;
        var conversation = new ConversationData
        {
            Title = request.Title?.Trim() ?? "Cuộc trò chuyện mới",
            CreatedAt = now, UpdatedAt = now
        };
        db.Conversations.Add(conversation);
        await db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(Get), new { id = conversation.Id }, ToResponse(conversation));
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ConversationResponse>>> List(
        CancellationToken ct, [FromQuery] int skip = 0, [FromQuery] int take = 20)
    {
        if (skip < 0 || take < 1 || take > 100)
            return Problem(statusCode: 400, detail: "skip phải >= 0; take từ 1 đến 100.");
        var conversations = await db.Conversations.AsNoTracking()
            .OrderByDescending(c => c.UpdatedAt).ThenByDescending(c => c.Id)
            .Skip(skip).Take(take)
            .Select(c => new ConversationResponse(c.Id, c.Title, c.CreatedAt, c.UpdatedAt))
            .ToListAsync(ct);
        return Ok(conversations);
    }

    [HttpGet("{id:long}")]
    public async Task<ActionResult<ConversationResponse>> Get(long id, CancellationToken ct)
    {
        var conversation = await db.Conversations.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, ct);
        return conversation is null ? NotFound() : Ok(ToResponse(conversation));
    }

    [HttpGet("{id:long}/messages")]
    public async Task<ActionResult<IReadOnlyList<MessageResponse>>> Messages(
        long id, CancellationToken ct, [FromQuery] int afterSequence = 0, [FromQuery] int take = 100)
    {
        if (afterSequence < 0 || take < 1 || take > 100)
            return Problem(statusCode: 400, detail: "afterSequence phải >= 0; take từ 1 đến 100.");
        if (!await db.Conversations.AnyAsync(c => c.Id == id, ct)) return NotFound();
        var messages = await db.MessageDatas.AsNoTracking()
            .Where(m => m.ConversationId == id && m.Sequence > afterSequence)
            .OrderBy(m => m.Sequence).Take(take).ToListAsync(ct);
        return Ok(messages.Select(MessageResponse.From).ToList());
    }

    [HttpPost("{id:long}/messages")]
    public async Task<ActionResult<ChatResponse>> Send(long id, SendMessageRequest request, CancellationToken ct)
    {
        var result = await chat.SendAsync(id, request.Message, ct);
        return CreatedAtAction(nameof(Messages), new { id }, result);
    }

    [HttpPost("{id:long}/messages/{messageId:long}/retry")]
    public async Task<ActionResult<ChatResponse>> Retry(long id, long messageId, CancellationToken ct) =>
        Ok(await chat.RetryAsync(id, messageId, ct));

    private static ConversationResponse ToResponse(ConversationData c) =>
        new(c.Id, c.Title, c.CreatedAt, c.UpdatedAt);
}
