using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    public partial class RegistrarComoFoi : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""ALTER TABLE "ItensCompra" ADD COLUMN IF NOT EXISTS "QuantidadeSobra" double precision NULL; ALTER TABLE "ItensCompra" ADD COLUMN IF NOT EXISTS "Faltou" boolean NOT NULL DEFAULT FALSE;""");
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "QuantidadeSobra", table: "ItensCompra");
            migrationBuilder.DropColumn(name: "Faltou", table: "ItensCompra");
        }
    }
}
