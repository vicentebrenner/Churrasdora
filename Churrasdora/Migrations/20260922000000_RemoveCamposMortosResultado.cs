using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class RemoveCamposMortosResultado : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "TotalPetiscosKg",
                table: "Resultados");

            migrationBuilder.DropColumn(
                name: "SacosCarvao",
                table: "Resultados");

            migrationBuilder.DropColumn(
                name: "GramasPorPessoa",
                table: "Resultados");

            migrationBuilder.DropColumn(
                name: "ValorPorPagante",
                table: "Resultados");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<double>(
                name: "TotalPetiscosKg",
                table: "Resultados",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0);

            migrationBuilder.AddColumn<int>(
                name: "SacosCarvao",
                table: "Resultados",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<double>(
                name: "GramasPorPessoa",
                table: "Resultados",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0);

            migrationBuilder.AddColumn<double>(
                name: "ValorPorPagante",
                table: "Resultados",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0);
        }
    }
}
