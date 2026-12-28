using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Churrasdora.Data
{
    public class ApplicationDbContext : IdentityDbContext<Usuario>
    {
        public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : base(options)
        {
        }

        public DbSet<Resultado> Resultados { get; set; }
        public DbSet<ColaboradorChurrasco> ColaboradoresChurrasco { get; set; }
        public DbSet<ConviteColaboracao> ConvitesColaboracao { get; set; }
        public DbSet<ItemCompra> ItensCompra { get; set; }
        public DbSet<Configuracao> Configuracoes { get; set; }
        public DbSet<Convidados> Convidados { get; set; }
        public DbSet<ConvidadoNomeado> ConvidadosNomeados { get; set; }
        public DbSet<ConvidadoPendente> ConvidadosPendentes { get; set; }
        public DbSet<PrecoProduto> PrecosProdutos { get; set; }
        public DbSet<ProdutoGenerico> ProdutosGenericos { get; set; }
        public DbSet<DicaChurrasco> DicasChurrasco { get; set; }
        public DbSet<ContaExcluida> ContasExcluidas { get; set; }
        public DbSet<Feedback> Feedbacks { get; set; }
        public DbSet<FeedbackHistorico> FeedbacksHistorico { get; set; }
        public DbSet<LogAuditoria> LogsAuditoria { get; set; }
        public DbSet<ComboPredefinido> CombosPredefinidos { get; set; }
        public DbSet<ComboOcultoUsuario> CombosOcultosUsuario { get; set; }
        public DbSet<Notificacao> Notificacoes { get; set; }
        public DbSet<NotificacaoUsuario> NotificacoesUsuario { get; set; }
        public DbSet<DispositivoPush> DispositivosPush { get; set; }

        protected override void OnModelCreating(ModelBuilder builder)
        {
            base.OnModelCreating(builder);

            var colaboradores = builder.Entity<ColaboradorChurrasco>();
            colaboradores.HasOne<Resultado>().WithMany().HasForeignKey(c => c.ResultadoId).OnDelete(DeleteBehavior.Cascade);
            colaboradores.HasOne<Usuario>().WithMany().HasForeignKey(c => c.UsuarioId).OnDelete(DeleteBehavior.Cascade);
            colaboradores.HasIndex(c => new { c.ResultadoId, c.UsuarioId }).IsUnique();

            var convitesColaboracao = builder.Entity<ConviteColaboracao>();
            convitesColaboracao.HasOne<Resultado>().WithMany().HasForeignKey(c => c.ResultadoId).OnDelete(DeleteBehavior.Cascade);
            convitesColaboracao.HasOne<Usuario>().WithMany().HasForeignKey(c => c.UsadoPor).OnDelete(DeleteBehavior.Cascade);
            convitesColaboracao.HasIndex(c => c.TokenHash).IsUnique();
            convitesColaboracao.Property(c => c.TokenHash).HasMaxLength(64);

            builder.Entity<FeedbackHistorico>()
                .HasOne(h => h.Feedback)
                .WithMany(f => f.Historico)
                .HasForeignKey(h => h.FeedbackId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<Resultado>()
                .HasOne(r => r.Usuario)
                .WithMany(u => u.Resultados)
                .HasForeignKey(r => r.UsuarioId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<Resultado>()
                .HasOne(r => r.Configuracao)
                .WithOne()
                .HasForeignKey<Resultado>(r => r.ConfiguracaoId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<Resultado>()
                .HasOne(r => r.Convidados)
                .WithOne()
                .HasForeignKey<Resultado>(r => r.ConvidadosId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<Resultado>()
                .HasMany(r => r.ListaDeCompras)
                .WithOne(i => i.Resultado)
                .HasForeignKey(i => i.ResultadoId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<ConvidadoNomeado>()
                .HasOne<Resultado>()
                .WithMany()
                .HasForeignKey(c => c.ResultadoId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<ConvidadoPendente>()
                .HasOne<Resultado>()
                .WithMany()
                .HasForeignKey(c => c.ResultadoId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<Resultado>()
                .HasIndex(r => r.LinkConvidadoToken)
                .IsUnique();

            builder.Entity<ComboPredefinido>()
                .HasOne<Usuario>()
                .WithMany()
                .HasForeignKey(c => c.UsuarioId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<ComboOcultoUsuario>()
                .HasKey(o => new { o.UsuarioId, o.ComboId });

            builder.Entity<ComboOcultoUsuario>()
                .HasOne<Usuario>()
                .WithMany()
                .HasForeignKey(o => o.UsuarioId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<ComboOcultoUsuario>()
                .HasOne<ComboPredefinido>()
                .WithMany()
                .HasForeignKey(o => o.ComboId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<Notificacao>()
                .HasOne<Usuario>()
                .WithMany()
                .HasForeignKey(n => n.UsuarioId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<Notificacao>()
                .HasIndex(n => new { n.UsuarioId, n.DataCriacao });

            builder.Entity<Notificacao>()
                .HasIndex(n => new { n.UsuarioId, n.Chave })
                .IsUnique();

            var dispositivos = builder.Entity<DispositivoPush>();
            dispositivos.HasKey(d => d.Token);
            dispositivos.Property(d => d.Token).HasMaxLength(PushService.LimiteToken);
            dispositivos.HasOne<Usuario>().WithMany().HasForeignKey(d => d.UsuarioId).OnDelete(DeleteBehavior.Cascade);

            builder.Entity<NotificacaoUsuario>()
                .HasKey(e => new { e.UsuarioId, e.NotificacaoId });

            builder.Entity<NotificacaoUsuario>()
                .HasOne<Usuario>()
                .WithMany()
                .HasForeignKey(e => e.UsuarioId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.Entity<NotificacaoUsuario>()
                .HasOne<Notificacao>()
                .WithMany()
                .HasForeignKey(e => e.NotificacaoId)
                .OnDelete(DeleteBehavior.Cascade);

            // PrecoProdutoRepository trata NomeProduto como chave de negócio única em todo
            // upsert/leitura -- índice único torna essa invariante explícita em schema.
            builder.Entity<PrecoProduto>()
                .HasIndex(p => p.NomeProduto)
                .IsUnique();

            builder.Entity<ProdutoGenerico>()
                .HasIndex(p => p.Nome)
                .IsUnique();

            // EF Core 8+ mapeia coleções primitivas (ex: listas de Enums) para arrays do PostgreSQL,
            // sem precisar de configuração extra.
        }
    }
}
