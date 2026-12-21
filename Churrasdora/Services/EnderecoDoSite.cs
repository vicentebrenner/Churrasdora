namespace Churrasdora.Business.Services
{
    /// <summary>Endereço público do site: na raiz do subdomínio próprio, ou sob /churrasdora nos outros hosts.</summary>
    public static class EnderecoDoSite
    {
        public const string Dominio = "churrasdora.vicentebrenner.com";
        public const string Url = "https://" + Dominio;

        public static bool EhDominioProprio(string? baseUrl) =>
            Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri) && uri.Host.Equals(Dominio, StringComparison.OrdinalIgnoreCase);

        /// <summary>Raiz (sem barra final) para montar links enviados aos usuários.</summary>
        public static string Raiz(string? baseUrl)
        {
            if (string.IsNullOrWhiteSpace(baseUrl) || EhDominioProprio(baseUrl)) return Url;
            var raiz = baseUrl.TrimEnd('/');
            return raiz.EndsWith("/churrasdora", StringComparison.OrdinalIgnoreCase) ? raiz : raiz + "/churrasdora";
        }
    }
}
