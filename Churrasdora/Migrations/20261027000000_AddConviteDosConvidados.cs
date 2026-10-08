using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddConviteDosConvidados : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "LinkConvidadoToken",
                table: "Resultados",
                type: "text",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ConvidadosPendentes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ConvidadoNomeadoId = table.Column<Guid>(type: "uuid", nullable: true),
                    DataCriacao = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    NaoBebeAlcool = table.Column<bool>(type: "boolean", nullable: false),
                    NaoComeCarne = table.Column<bool>(type: "boolean", nullable: false),
                    Nome = table.Column<string>(type: "text", nullable: false),
                    ResultadoId = table.Column<Guid>(type: "uuid", nullable: false),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    Tipo = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ConvidadosPendentes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ConvidadosPendentes_Resultados_ResultadoId",
                        column: x => x.ResultadoId,
                        principalTable: "Resultados",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Resultados_LinkConvidadoToken",
                table: "Resultados",
                column: "LinkConvidadoToken",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ConvidadosPendentes_ResultadoId",
                table: "ConvidadosPendentes",
                column: "ResultadoId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ConvidadosPendentes");

            migrationBuilder.DropIndex(
                name: "IX_Resultados_LinkConvidadoToken",
                table: "Resultados");

            migrationBuilder.DropColumn(
                name: "LinkConvidadoToken",
                table: "Resultados");
        }
    }
}
