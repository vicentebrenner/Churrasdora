using System;

namespace Churrasdora.Business.Models
{
    /// <summary>
    /// Representa o preço médio de um produto de churrasco,
    /// atualizado periodicamente pelo ScraperSupermercadoService.
    /// </summary>
    public class PrecoProduto
    {
        public Guid Id { get; set; } = Guid.NewGuid();

        /// <summary>
        /// Chave de busca — mesmo nome usado no dicionário de fallback do CalculadoraService
        /// (ex: "Picanha", "Costela", "Linguica").
        /// </summary>
        public string NomeProduto { get; set; } = string.Empty;

        public string Categoria { get; set; } = string.Empty;

        public decimal ValorPorKg { get; set; }

        public DateTime DataAtualizacao { get; set; } = DateTime.UtcNow;

        /// <summary>
        /// Quando true, indica que o preço foi ajustado manualmente pelo Super Admin.
        /// O scraper (ScraperSupermercadoService) não sobrescreve preços marcados assim.
        /// </summary>
        public bool AjustadoManualmente { get; set; } = false;
    }
}
