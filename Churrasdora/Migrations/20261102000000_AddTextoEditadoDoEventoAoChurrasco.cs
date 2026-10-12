using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddTextoEditadoDoEventoAoChurrasco : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "TextoEventoBase",
                table: "Resultados",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TextoEventoEditado",
                table: "Resultados",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "TextoEventoBase",
                table: "Resultados");

            migrationBuilder.DropColumn(
                name: "TextoEventoEditado",
                table: "Resultados");
        }
    }
}
