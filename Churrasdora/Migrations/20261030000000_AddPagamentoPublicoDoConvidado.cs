using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddPagamentoPublicoDoConvidado : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "PixPublico",
                table: "Resultados",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "PagamentoStatus",
                table: "ConvidadosPendentes",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<double>(
                name: "PagamentoValor",
                table: "ConvidadosPendentes",
                type: "double precision",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PixPublico",
                table: "Resultados");

            migrationBuilder.DropColumn(
                name: "PagamentoStatus",
                table: "ConvidadosPendentes");

            migrationBuilder.DropColumn(
                name: "PagamentoValor",
                table: "ConvidadosPendentes");
        }
    }
}
