using System.Text.Json;
using System.Text.Json.Serialization;

namespace Churrasdora.Business.Services;

// O PostgreSQL recusa o caractere nulo em texto: sem isto ele viraria erro 500.
public sealed class TextoSemNuloJsonConverter : JsonConverter<string>
{
    public override string? Read(ref Utf8JsonReader leitor, Type tipo, JsonSerializerOptions opcoes) => leitor.GetString()?.Replace("\0", string.Empty);
    public override void Write(Utf8JsonWriter escritor, string valor, JsonSerializerOptions opcoes) => escritor.WriteStringValue(valor);
}
