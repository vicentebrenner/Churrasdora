using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class RenameIdosoAddBebidas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameColumn(
                name: "Idosos",
                table: "Convidados",
                newName: "AdultosSemAlcool");

            migrationBuilder.AddColumn<bool>(
                name: "CalcularBebidas",
                table: "Configuracoes",
                type: "boolean",
                nullable: false,
                defaultValue: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CalcularBebidas",
                table: "Configuracoes");

            migrationBuilder.RenameColumn(
                name: "AdultosSemAlcool",
                table: "Convidados",
                newName: "Idosos");
        }
    }
}
