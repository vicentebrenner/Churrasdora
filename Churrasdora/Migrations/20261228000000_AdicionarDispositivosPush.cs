using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    public partial class AdicionarDispositivosPush : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                CREATE TABLE IF NOT EXISTS "DispositivosPush" (
                    "Token" character varying(512) PRIMARY KEY,
                    "UsuarioId" text NOT NULL REFERENCES "AspNetUsers" ("Id") ON DELETE CASCADE,
                    "AtualizadoEm" timestamp without time zone NOT NULL
                );
                CREATE INDEX IF NOT EXISTS "IX_DispositivosPush_UsuarioId"
                    ON "DispositivosPush" ("UsuarioId");
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable("DispositivosPush");
        }
    }
}
