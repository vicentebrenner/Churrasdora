using System;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace Churrasdora.Business.Services
{
    // Token do link público de convite: 24 bytes aleatórios em base64 url-safe (32 caracteres), impossível de adivinhar.
    public static class LinkConvidado
    {
        private static readonly Regex Formato = new Regex("^[A-Za-z0-9_-]{32}\\z", RegexOptions.Compiled);

        public static string NovoToken() =>
            Convert.ToBase64String(RandomNumberGenerator.GetBytes(24)).Replace('+', '-').Replace('/', '_');

        public static bool TokenValido(string? token) => token != null && Formato.IsMatch(token);
    }
}
