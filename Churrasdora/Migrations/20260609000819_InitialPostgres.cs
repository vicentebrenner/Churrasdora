using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class InitialPostgres : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Configuracoes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    CortesBovinos = table.Column<int[]>(type: "integer[]", nullable: false),
                    CortesSuinos = table.Column<int[]>(type: "integer[]", nullable: false),
                    CortesFrango = table.Column<int[]>(type: "integer[]", nullable: false),
                    Petiscos = table.Column<int[]>(type: "integer[]", nullable: false),
                    CalcularCarvao = table.Column<bool>(type: "boolean", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Configuracoes", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Convidados",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Homens = table.Column<int>(type: "integer", nullable: false),
                    Mulheres = table.Column<int>(type: "integer", nullable: false),
                    Idosos = table.Column<int>(type: "integer", nullable: false),
                    Criancas = table.Column<int>(type: "integer", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Convidados", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Resultados",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    NomeEvento = table.Column<string>(type: "text", nullable: false),
                    TotalCarneKg = table.Column<double>(type: "double precision", nullable: false),
                    TotalPetiscosKg = table.Column<double>(type: "double precision", nullable: false),
                    SacosCarvao = table.Column<int>(type: "integer", nullable: false),
                    GramasPorPessoa = table.Column<double>(type: "double precision", nullable: false),
                    ValorPorPagante = table.Column<double>(type: "double precision", nullable: false),
                    ConfiguracaoId = table.Column<Guid>(type: "uuid", nullable: false),
                    ConvidadosId = table.Column<Guid>(type: "uuid", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Resultados", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Resultados_Configuracoes_ConfiguracaoId",
                        column: x => x.ConfiguracaoId,
                        principalTable: "Configuracoes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Resultados_Convidados_ConvidadosId",
                        column: x => x.ConvidadosId,
                        principalTable: "Convidados",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ItensCompra",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    NomeEvento = table.Column<string>(type: "text", nullable: false),
                    ResultadoId = table.Column<Guid>(type: "uuid", nullable: false),
                    Nome = table.Column<string>(type: "text", nullable: false),
                    Categoria = table.Column<int>(type: "integer", nullable: false),
                    Quantidade = table.Column<double>(type: "double precision", nullable: false),
                    UnidadeMedida = table.Column<string>(type: "text", nullable: false),
                    ValorAproximado = table.Column<double>(type: "double precision", nullable: false),
                    Comprado = table.Column<bool>(type: "boolean", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ItensCompra", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ItensCompra_Resultados_ResultadoId",
                        column: x => x.ResultadoId,
                        principalTable: "Resultados",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ItensCompra_ResultadoId",
                table: "ItensCompra",
                column: "ResultadoId");

            migrationBuilder.CreateIndex(
                name: "IX_Resultados_ConfiguracaoId",
                table: "Resultados",
                column: "ConfiguracaoId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Resultados_ConvidadosId",
                table: "Resultados",
                column: "ConvidadosId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ItensCompra");

            migrationBuilder.DropTable(
                name: "Resultados");

            migrationBuilder.DropTable(
                name: "Configuracoes");

            migrationBuilder.DropTable(
                name: "Convidados");
        }
    }
}
