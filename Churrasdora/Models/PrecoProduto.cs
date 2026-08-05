using System;

namespace Churrasdora.Business.Models
{
    /// <summary>
    /// Representa o preço médio de um produto de churrasco,
    /// atualizado periodicamente pelo ScraperSupermercadoService.
    /// </summary>
    public class PrecoProduto
    {
        /// <summary>Identificador único do registro.</summary>
        public Guid Id { get; set; } = Guid.NewGuid();

        /// <summary>
        /// Chave de busca — mesmo nome usado no dicionário de fallback do CalculadoraService
        /// (ex: "Picanha", "Costela", "Linguica").
        /// </summary>
        public string NomeProduto { get; set; } = string.Empty;

        /// <summary>Categoria do produto (ex: Bovino, Suino, Frango, Petisco, Outros).</summary>
        public string Categoria { get; set; } = string.Empty;

        /// <summary>Valor médio por kg em reais, calculado a partir dos preços coletados no scraping.</summary>
        public decimal ValorPorKg { get; set; }

        /// <summary>Data e hora da última atualização do preço via scraping.</summary>
        public DateTime DataAtualizacao { get; set; } = DateTime.UtcNow;

        /// <summary>
        /// Quando true, indica que o preço foi ajustado manualmente pelo Super Admin.
        /// O scraper (ScraperSupermercadoService) não sobrescreve preços marcados assim.
        /// </summary>
        public bool AjustadoManualmente { get; set; } = false;
    }
}
