using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace AgentApi.Services;

public sealed class ChatExceptionHandler(
    IProblemDetailsService problemDetails,
    ILogger<ChatExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(
        HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        // The client disconnected. The stored user message can be retried later.
        if (exception is OperationCanceledException && context.RequestAborted.IsCancellationRequested)
        {
            context.Response.StatusCode = 499;
            return true;
        }

        var status = exception is ChatApiException chat
            ? chat.StatusCode : StatusCodes.Status500InternalServerError;
        if (status >= 500) logger.LogError(exception, "Chat API request failed");
        context.Response.StatusCode = status;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = context,
            ProblemDetails = new ProblemDetails
            {
                Status = status,
                Title = status switch
                {
                    400 => "Yêu cầu không hợp lệ",
                    404 => "Không tìm thấy",
                    409 => "Cuộc trò chuyện chưa sẵn sàng",
                    502 => "Model không trả lời được",
                    504 => "Model phản hồi quá lâu",
                    _ => "Lỗi xử lý yêu cầu"
                },
                Detail = exception is ChatApiException ? exception.Message
                    : "Không thể xử lý yêu cầu. Kiểm tra log backend và kết nối PostgreSQL.",
                Extensions = { ["traceId"] = context.TraceIdentifier }
            }
        });
    }
}
