using AgentApi.Models;
using Microsoft.EntityFrameworkCore;

namespace AgentApi.Datas
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }
        
        public DbSet<ConversationData> Conversations => Set<ConversationData>();
        public DbSet<MessageData> MessageDatas => Set<MessageData>();

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.Entity<ConversationData>()
                .HasMany(c => c.MessageDatas)
                .WithOne()
                .HasForeignKey(m => m.ConversationId);
        }
    }
}
