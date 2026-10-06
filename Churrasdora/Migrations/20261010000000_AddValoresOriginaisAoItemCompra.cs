using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddValoresOriginaisAoItemCompra : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<double>(
                name: "QuantidadeOriginal",
                table: "ItensCompra",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "ValorOriginal",
                table: "ItensCompra",
                type: "double precision",
                nullable: true);

            // Item que nunca foi ajustado ainda está no valor calculado; o ajustado fica sem original.
            migrationBuilder.Sql(@"UPDATE ""ItensCompra"" SET ""QuantidadeOriginal"" = ""Quantidade"", ""ValorOriginal"" = ""ValorAproximado"" WHERE NOT ""AjustadoPeloUsuario"" AND NOT ""QuantidadeAjustadaPeloUsuario"";");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "QuantidadeOriginal",
                table: "ItensCompra");

            migrationBuilder.DropColumn(
                name: "ValorOriginal",
                table: "ItensCompra");
        }
    }
}
