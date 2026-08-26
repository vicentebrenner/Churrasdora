using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces
{
    public interface IPasswordResetService
    {
        Task EnviarLinkRedefinicaoAsync(Usuario usuario);
    }
}
