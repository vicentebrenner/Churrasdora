using System;
using System.Linq;
using System.Text.RegularExpressions;

namespace Churrasdora.Business.Services
{
    public static class ChavePixValidacao
    {
        public const string Mensagem = "Chave Pix inválida. Use CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória.";

        private static readonly Regex Email = new(@"^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$", RegexOptions.Compiled);
        private static readonly Regex Aleatoria = new(@"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", RegexOptions.Compiled);
        private static readonly Regex MascaraCpf = new(@"^\d{3}\.\d{3}\.\d{3}-\d{2}$", RegexOptions.Compiled);
        private static readonly Regex MascaraCnpj = new(@"^\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}$", RegexOptions.Compiled);
        private static readonly Regex DigitosEPontuacao = new(@"^[\d\s().\-/+]+$", RegexOptions.Compiled);

        // Devolve a mensagem de erro (ou null); texto vazio limpa a chave. Telefone sai como +55DDDNUMERO, CPF/CNPJ só com dígitos.
        public static string? Normalizar(string? texto, out string? chave, out string? tipo)
        {
            chave = null;
            tipo = null;
            var bruto = (texto ?? string.Empty).Trim();
            if (bruto.Length == 0) return null;
            if (bruto.Length > 100 || bruto.Any(char.IsControl)) return Mensagem;

            var minusculo = bruto.ToLowerInvariant();
            if (minusculo.Contains('@'))
            {
                if (minusculo.Length > 77 || !Email.IsMatch(minusculo)) return Mensagem;
                chave = minusculo;
                tipo = "email";
                return null;
            }

            if (Aleatoria.IsMatch(minusculo))
            {
                chave = minusculo;
                tipo = "aleatoria";
                return null;
            }

            if (!DigitosEPontuacao.IsMatch(bruto)) return Mensagem;

            var digitos = new string(bruto.Where(char.IsDigit).ToArray());
            if (MascaraCpf.IsMatch(bruto))
            {
                if (!CpfValido(digitos)) return Mensagem;
                chave = digitos;
                tipo = "cpf";
                return null;
            }

            if (MascaraCnpj.IsMatch(bruto))
            {
                if (!CnpjValido(digitos)) return Mensagem;
                chave = digitos;
                tipo = "cnpj";
                return null;
            }

            var pareceTelefone = bruto.StartsWith('+') || bruto.Contains('(');
            if (pareceTelefone && Telefone(digitos, out var telefone))
            {
                chave = telefone;
                tipo = "telefone";
                return null;
            }

            if (digitos.Length == 11 && CpfValido(digitos))
            {
                chave = digitos;
                tipo = "cpf";
                return null;
            }

            if (digitos.Length == 14 && CnpjValido(digitos))
            {
                chave = digitos;
                tipo = "cnpj";
                return null;
            }

            if (Telefone(digitos, out telefone))
            {
                chave = telefone;
                tipo = "telefone";
                return null;
            }

            return Mensagem;
        }

        // Celular brasileiro: DDD de 2 dígitos (sem zero na frente), 9 e mais 8 dígitos, com ou sem o 55 do país.
        private static bool Telefone(string digitos, out string telefone)
        {
            telefone = string.Empty;
            if (digitos.Length == 13 && digitos.StartsWith("55")) digitos = digitos[2..];
            if (digitos.Length != 11 || digitos[0] == '0' || digitos[2] != '9') return false;

            telefone = "+55" + digitos;
            return true;
        }

        private static bool CpfValido(string d)
        {
            if (d.Distinct().Count() == 1) return false;
            for (var n = 9; n < 11; n++)
            {
                var soma = 0;
                for (var i = 0; i < n; i++) soma += (d[i] - '0') * (n + 1 - i);
                var dv = soma * 10 % 11;
                if (dv == 10) dv = 0;
                if (dv != d[n] - '0') return false;
            }
            return true;
        }

        private static bool CnpjValido(string d)
        {
            if (d.Distinct().Count() == 1) return false;
            return DigitoCnpj(d, new[] { 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2 }) == d[12] - '0'
                && DigitoCnpj(d, new[] { 6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2 }) == d[13] - '0';
        }

        private static int DigitoCnpj(string d, int[] pesos)
        {
            var soma = 0;
            for (var i = 0; i < pesos.Length; i++) soma += (d[i] - '0') * pesos[i];
            var resto = soma % 11;
            return resto < 2 ? 0 : 11 - resto;
        }
    }
}
