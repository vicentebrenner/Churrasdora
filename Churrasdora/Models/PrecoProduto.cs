using System;

namespace Churrasdora.Business.Models
{
    public class PrecoProduto
    {
        public Guid Id { get; set; } = Guid.NewGuid();

        // Deve bater com a chave usada em PrecosFallback.cs.
        public string NomeProduto { get; set; } = string.Empty;

        public string Categoria { get; set; } = string.Empty;

        public decimal ValorPorKg { get; set; }

        public DateTime DataAtualizacao { get; set; } = DateTime.UtcNow;

        // Scraper não sobrescreve o preço quando true.
        public bool AjustadoManualmente { get; set; } = false;
    }
}
