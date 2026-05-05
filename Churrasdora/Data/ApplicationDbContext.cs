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

        protected override void OnModelCreating(ModelBuilder builder)
        {
            base.OnModelCreating(builder);

            // Mapeia Resultado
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

            // No PostgreSQL com EF Core 8+, coleções primitivas (como listas de Enums) são nativamente suportadas como Arrays.
            builder.Entity<Configuracao>()
                .Property(c => c.CortesBovinos)
                .HasColumnType("integer[]");
            builder.Entity<Configuracao>()
                .Property(c => c.CortesSuinos)
                .HasColumnType("integer[]");
            builder.Entity<Configuracao>()
                .Property(c => c.CortesFrango)
                .HasColumnType("integer[]");
            builder.Entity<Configuracao>()
                .Property(c => c.Petiscos)
                .HasColumnType("integer[]");
        }
    }
}
