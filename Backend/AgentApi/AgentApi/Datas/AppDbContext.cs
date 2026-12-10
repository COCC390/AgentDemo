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
                .Property(c => c.Title)
                .HasMaxLength(200)
                .IsRequired();

            modelBuilder.Entity<ConversationData>()
                .Property(c => c.CreatedAt)
                .HasColumnType("timestamp with time zone");

            modelBuilder.Entity<ConversationData>()
                .Property(c => c.UpdatedAt)
                .HasColumnType("timestamp with time zone");

            modelBuilder.Entity<ConversationData>()
                .HasIndex(c => c.UpdatedAt);

            modelBuilder.Entity<ConversationData>()
                .HasMany(c => c.MessageDatas)
                .WithOne()
                .HasForeignKey(m => m.ConversationId)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<MessageData>()
                .Property(m => m.Message)
                .IsRequired();

            modelBuilder.Entity<MessageData>()
                .Property(m => m.CreatedAt)
                .HasColumnType("timestamp with time zone");

            modelBuilder.Entity<MessageData>()
                .HasIndex(m => new { m.ConversationId, m.Sequence })
                .IsUnique();
        }
    }
}
