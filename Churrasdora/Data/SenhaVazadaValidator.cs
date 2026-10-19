using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Microsoft.AspNetCore.Identity;

namespace Churrasdora.Data
{
    public class SenhaVazadaValidator : IPasswordValidator<Usuario>
    {
        private readonly VerificadorSenhaVazada _verificador;

        public SenhaVazadaValidator(VerificadorSenhaVazada verificador)
        {
            _verificador = verificador;
        }

        public async Task<IdentityResult> ValidateAsync(UserManager<Usuario> manager, Usuario user, string? password)
        {
            if (string.IsNullOrEmpty(password) || !await _verificador.SenhaVazadaAsync(password))
            {
                return IdentityResult.Success;
            }

            return IdentityResult.Failed(new IdentityError
            {
                Code = "SenhaVazada",
                Description = "Essa senha já apareceu em vazamentos de dados na internet. Escolha outra."
            });
        }
    }
}
