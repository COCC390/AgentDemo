namespace AgentApi.Services;

public sealed class ChatApiException(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}
