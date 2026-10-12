using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddPrevisaoDoTempoAoChurrasco : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "AjusteCalorPercentual",
                table: "Resultados",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "TemperaturaNoCalculo",
                table: "Resultados",
                type: "integer",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AjusteCalorPercentual",
                table: "Resultados");

            migrationBuilder.DropColumn(
                name: "TemperaturaNoCalculo",
                table: "Resultados");
        }
    }
}
