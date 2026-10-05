namespace Churrasdora.Business.Models
{
    // Combo geral (do app) que um usuário escolheu ocultar dos chips; os combos pessoais usam ComboPredefinido.Oculto.
    public class ComboOcultoUsuario
    {
        public string UsuarioId { get; set; } = string.Empty;
        public Guid ComboId { get; set; }
    }
}
