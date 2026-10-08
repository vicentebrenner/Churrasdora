using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddValorPagoEAjudaAoConvidadoNomeado : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<double>(
                name: "Ajuda",
                table: "ConvidadosNomeados",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0);

            migrationBuilder.AddColumn<double>(
                name: "ValorPago",
                table: "ConvidadosNomeados",
                type: "double precision",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Ajuda",
                table: "ConvidadosNomeados");

            migrationBuilder.DropColumn(
                name: "ValorPago",
                table: "ConvidadosNomeados");
        }
    }
}
