using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddConvidadosNomeados : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ConvidadosNomeados",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ResultadoId = table.Column<Guid>(type: "uuid", nullable: false),
                    Nome = table.Column<string>(type: "text", nullable: false),
                    Tipo = table.Column<int>(type: "integer", nullable: false),
                    NaoBebeAlcool = table.Column<bool>(type: "boolean", nullable: false),
                    NaoComeCarne = table.Column<bool>(type: "boolean", nullable: false),
                    ConfirmouPresenca = table.Column<bool>(type: "boolean", nullable: false),
                    JaPagou = table.Column<bool>(type: "boolean", nullable: false),
                    Leva = table.Column<string[]>(type: "text[]", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ConvidadosNomeados", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ConvidadosNomeados_Resultados_ResultadoId",
                        column: x => x.ResultadoId,
                        principalTable: "Resultados",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ConvidadosNomeados_ResultadoId",
                table: "ConvidadosNomeados",
                column: "ResultadoId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ConvidadosNomeados");
        }
    }
}
