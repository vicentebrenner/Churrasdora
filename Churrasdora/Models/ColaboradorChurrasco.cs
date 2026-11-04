using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Models;

public sealed class ColaboradorChurrasco : Base
{
    public Guid ResultadoId { get; set; }
    public string UsuarioId { get; set; } = string.Empty;
    public PapelColaborador Papel { get; set; }
}

public sealed class ConviteColaboracao
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ResultadoId { get; set; }
    public PapelColaborador Papel { get; set; }
    public string TokenHash { get; set; } = string.Empty;
    public DateTime ExpiraEm { get; set; }
    public DateTime CriadoEm { get; set; }
    public DateTime? UsadoEm { get; set; }
    public string? UsadoPor { get; set; }
}
