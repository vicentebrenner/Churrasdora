using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddAjustadoManualmenteToPrecoProduto : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "AjustadoManualmente",
                table: "PrecosProdutos",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AjustadoManualmente",
                table: "PrecosProdutos");
        }
    }
}
