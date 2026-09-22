using System;

namespace Churrasdora.Business.Models
{
    public class DicaChurrasco
    {
        public Guid Id { get; set; } = Guid.NewGuid();

        public string Texto { get; set; } = string.Empty;

        public DateTime DataCriacao { get; set; } = DateTime.UtcNow;
    }
}
