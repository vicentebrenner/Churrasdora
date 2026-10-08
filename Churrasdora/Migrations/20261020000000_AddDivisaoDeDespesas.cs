using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddDivisaoDeDespesas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "CobrarCriancas",
                table: "Resultados",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "DividirConta",
                table: "Resultados",
                type: "boolean",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "NaoPaga",
                table: "ConvidadosNomeados",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CobrarCriancas",
                table: "Resultados");

            migrationBuilder.DropColumn(
                name: "DividirConta",
                table: "Resultados");

            migrationBuilder.DropColumn(
                name: "NaoPaga",
                table: "ConvidadosNomeados");
        }
    }
}
