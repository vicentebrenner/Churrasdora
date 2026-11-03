using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    public partial class UsarHistoricoDeSobras : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""ALTER TABLE "Configuracoes" ADD COLUMN IF NOT EXISTS "UsarHistorico" boolean NOT NULL DEFAULT FALSE;""");
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "UsarHistorico", table: "Configuracoes");
        }
    }
}
