using Microsoft.Extensions.Caching.Memory;

namespace Churrasdora.Business.Services;

public sealed class ControleEnviosEmail(IMemoryCache cache)
{
    private readonly object _trava = new();
    private record Janela(int Total, DateTimeOffset Ate);

    public bool TentarReservar(string chave, TimeSpan duracao, int limite = 1)
    {
        lock (_trava)
        {
            var agora = DateTimeOffset.UtcNow;
            var janela = cache.TryGetValue(chave, out Janela? atual) && atual != null && atual.Ate > agora
                ? atual : new Janela(0, agora + duracao);
            if (janela.Total >= limite) return false;
            cache.Set(chave, janela with { Total = janela.Total + 1 }, janela.Ate);
            return true;
        }
    }
}
