using System.Threading.Tasks;

namespace Churrasdora.Interfaces
{
    public interface IEmailSender
    {
        Task EnviarAsync(string destinatario, string assunto, string corpoHtml);
    }
}
