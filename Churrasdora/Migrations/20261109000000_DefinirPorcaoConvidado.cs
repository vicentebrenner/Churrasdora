using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    public partial class DefinirPorcaoConvidado : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""ALTER TABLE "ConvidadosNomeados" ADD COLUMN IF NOT EXISTS "Porcao" integer NOT NULL DEFAULT 1;""");
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "Porcao", table: "ConvidadosNomeados");
        }
    }
}
