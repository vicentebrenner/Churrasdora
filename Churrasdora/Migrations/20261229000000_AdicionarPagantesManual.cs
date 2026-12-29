using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    public partial class AdicionarPagantesManual : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "PagantesManual",
                table: "Resultados",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "PagaManual",
                table: "ConvidadosNomeados",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "PagantesManual", table: "Resultados");
            migrationBuilder.DropColumn(name: "PagaManual", table: "ConvidadosNomeados");
        }
    }
}
