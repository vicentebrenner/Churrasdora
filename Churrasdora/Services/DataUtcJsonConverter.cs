using System.Text.Json;
using System.Text.Json.Serialization;

namespace Churrasdora.Services
{
    // O Postgres devolve timestamps sem fuso (Kind Unspecified), e o JSON sairia sem o "Z": o navegador leria como horário local.
    // Toda data do sistema é UTC, então sempre serializamos com o "Z".
    public class DataUtcJsonConverter : JsonConverter<DateTime>
    {
        public override DateTime Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            return reader.GetDateTime();
        }

        public override void Write(Utf8JsonWriter writer, DateTime value, JsonSerializerOptions options)
        {
            var utc = value.Kind switch
            {
                DateTimeKind.Utc => value,
                DateTimeKind.Local => value.ToUniversalTime(),
                _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
            };
            writer.WriteStringValue(utc);
        }
    }
}
