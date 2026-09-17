using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class BebidasSelecionaveisECategoriaPropria : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CalcularBebidas",
                table: "Configuracoes");

            migrationBuilder.AddColumn<int[]>(
                name: "Bebidas",
                table: "Configuracoes",
                type: "integer[]",
                nullable: false,
                defaultValue: new int[0]);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Bebidas",
                table: "Configuracoes");

            migrationBuilder.AddColumn<bool>(
                name: "CalcularBebidas",
                table: "Configuracoes",
                type: "boolean",
                nullable: false,
                defaultValue: true);
        }
    }
}
