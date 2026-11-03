using Churrasdora.Business.Models;
using Churrasdora.Data;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Caching.Memory;

namespace Churrasdora.Business.Services;

public sealed class ExclusaoContaService(ApplicationDbContext db, UserManager<Usuario> usuarios,
    IResultadoRepository resultados, IFeedbackRepository feedbacks, IContaExcluidaRepository contasExcluidas,
    IMemoryCache cache, ILogger<ExclusaoContaService> logger)
{
    public async Task<IdentityResult> ExcluirContaCompleta(Usuario usuario)
    {
        await using var transacao = await db.Database.BeginTransactionAsync();
        try
        {
            await resultados.RemoverResultadosPorUsuarioIdAsync(usuario.Id);
            await feedbacks.AnonimizarPorUsuarioId(usuario.Id);
            var resultado = await usuarios.DeleteAsync(usuario);
            if (!resultado.Succeeded)
            {
                await transacao.RollbackAsync();
                db.ChangeTracker.Clear();
                return resultado;
            }
            await contasExcluidas.Registrar(usuario.Nome, usuario.Email ?? string.Empty);
            await transacao.CommitAsync();
            cache.Remove($"sstamp_{usuario.Id}");
            return resultado;
        }
        catch (Exception ex)
        {
            await transacao.RollbackAsync();
            db.ChangeTracker.Clear();
            logger.LogError(ex, "Erro ao excluir a conta e seus dados associados");
            throw;
        }
    }
}
