using Churrasdora.Business.Models;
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
        public DbSet<ItemCompra> ItensCompra { get; set; }
        public DbSet<Configuracao> Configuracoes { get; set; }
        public DbSet<Convidados> Convidados { get; set; }

        /// <summary>Tabela de preços dinâmicos atualizados pelo ScraperSupermercadoService.</summary>
        public DbSet<PrecoProduto> PrecosProdutos { get; set; }

        /// <summary>Dicas de churrasco exibidas (aleatoriamente) na tela inicial do app.</summary>
        public DbSet<DicaChurrasco> DicasChurrasco { get; set; }

        /// <summary>Registro de auditoria de contas autoexcluídas, para o Super Admin acompanhar churn.</summary>
        public DbSet<ContaExcluida> ContasExcluidas { get; set; }

        /// <summary>Feedback (estrelas + mensagem opcional) enviado pelos usuários pelo app.</summary>
        public DbSet<Feedback> Feedbacks { get; set; }

        /// <summary>Histórico de revisões/edições dos feedbacks.</summary>
        public DbSet<FeedbackHistorico> FeedbacksHistorico { get; set; }

        /// <summary>Log de auditoria das ações do Super Admin dentro do painel.</summary>
        public DbSet<LogAuditoria> LogsAuditoria { get; set; }

        protected override void OnModelCreating(ModelBuilder builder)
        {
            base.OnModelCreating(builder);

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

            // PrecoProdutoRepository trata NomeProduto como chave de negócio única em todo
            // upsert/leitura -- índice único torna essa invariante explícita em schema (migration
            // AddUniqueIndexToPrecoProdutoNomeProduto).
            builder.Entity<PrecoProduto>()
                .HasIndex(p => p.NomeProduto)
                .IsUnique();

            // EF Core 8+ mapeia coleções primitivas (ex: listas de Enums) para JSON automaticamente,
            // sem precisar de configuração extra.
        }
    }
}
