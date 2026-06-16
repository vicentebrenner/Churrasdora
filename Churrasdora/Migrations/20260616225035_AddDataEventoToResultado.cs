using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddDataEventoToResultado : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DataEvento",
                table: "Resultados",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsNoite",
                table: "Resultados",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DataEvento",
                table: "Resultados");

            migrationBuilder.DropColumn(
                name: "IsNoite",
                table: "Resultados");
        }
    }
}
