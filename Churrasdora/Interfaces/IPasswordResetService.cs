using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces
{
    public interface IPasswordResetService
    {
        Task EnviarLinkRedefinicaoAsync(Usuario usuario);

        // Monta o e-mail na hora e envia sem a requisição esperar: o tempo de resposta não pode
        // revelar se o e-mail tem conta (usado só pelo endpoint público esqueci-senha).
        Task EnviarLinkRedefinicaoEmSegundoPlanoAsync(Usuario usuario);
    }
}
