using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    public partial class AdicionarColaboracaoChurrasco : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                CREATE TABLE IF NOT EXISTS "ColaboradoresChurrasco" (
                    "Id" uuid PRIMARY KEY,
                    "ResultadoId" uuid NOT NULL REFERENCES "Resultados" ("Id") ON DELETE CASCADE,
                    "UsuarioId" text NOT NULL REFERENCES "AspNetUsers" ("Id") ON DELETE CASCADE,
                    "Papel" integer NOT NULL,
                    "DataCriacao" timestamp without time zone NOT NULL
                );
                CREATE UNIQUE INDEX IF NOT EXISTS "IX_ColaboradoresChurrasco_ResultadoId_UsuarioId"
                    ON "ColaboradoresChurrasco" ("ResultadoId", "UsuarioId");
                CREATE INDEX IF NOT EXISTS "IX_ColaboradoresChurrasco_UsuarioId"
                    ON "ColaboradoresChurrasco" ("UsuarioId");

                CREATE TABLE IF NOT EXISTS "ConvitesColaboracao" (
                    "Id" uuid PRIMARY KEY,
                    "ResultadoId" uuid NOT NULL REFERENCES "Resultados" ("Id") ON DELETE CASCADE,
                    "Papel" integer NOT NULL,
                    "TokenHash" character varying(64) NOT NULL,
                    "ExpiraEm" timestamp without time zone NOT NULL,
                    "CriadoEm" timestamp without time zone NOT NULL,
                    "UsadoEm" timestamp without time zone,
                    "UsadoPor" text REFERENCES "AspNetUsers" ("Id") ON DELETE CASCADE
                );
                CREATE UNIQUE INDEX IF NOT EXISTS "IX_ConvitesColaboracao_TokenHash"
                    ON "ConvitesColaboracao" ("TokenHash");
                CREATE INDEX IF NOT EXISTS "IX_ConvitesColaboracao_ResultadoId"
                    ON "ConvitesColaboracao" ("ResultadoId");
                CREATE INDEX IF NOT EXISTS "IX_ConvitesColaboracao_UsadoPor"
                    ON "ConvitesColaboracao" ("UsadoPor");
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable("ConvitesColaboracao");
            migrationBuilder.DropTable("ColaboradoresChurrasco");
        }
    }
}
