using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class RemoveLogin : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Configuracoes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    CortesBovinos = table.Column<string>(type: "TEXT", nullable: false),
                    CortesSuinos = table.Column<string>(type: "TEXT", nullable: false),
                    CortesFrango = table.Column<string>(type: "TEXT", nullable: false),
                    Petiscos = table.Column<string>(type: "TEXT", nullable: false),
                    CalcularCarvao = table.Column<bool>(type: "INTEGER", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Configuracoes", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Convidados",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    Homens = table.Column<int>(type: "INTEGER", nullable: false),
                    Mulheres = table.Column<int>(type: "INTEGER", nullable: false),
                    Idosos = table.Column<int>(type: "INTEGER", nullable: false),
                    Criancas = table.Column<int>(type: "INTEGER", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Convidados", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Resultados",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    NomeEvento = table.Column<string>(type: "TEXT", nullable: false),
                    TotalCarneKg = table.Column<double>(type: "REAL", nullable: false),
                    TotalPetiscosKg = table.Column<double>(type: "REAL", nullable: false),
                    SacosCarvao = table.Column<int>(type: "INTEGER", nullable: false),
                    GramasPorPessoa = table.Column<double>(type: "REAL", nullable: false),
                    ValorPorPagante = table.Column<double>(type: "REAL", nullable: false),
                    ConfiguracaoId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ConvidadosId = table.Column<Guid>(type: "TEXT", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "TEXT", nullable: false)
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
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    NomeEvento = table.Column<string>(type: "TEXT", nullable: false),
                    ResultadoId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Nome = table.Column<string>(type: "TEXT", nullable: false),
                    Categoria = table.Column<int>(type: "INTEGER", nullable: false),
                    Quantidade = table.Column<double>(type: "REAL", nullable: false),
                    UnidadeMedida = table.Column<string>(type: "TEXT", nullable: false),
                    ValorAproximado = table.Column<double>(type: "REAL", nullable: false),
                    Comprado = table.Column<bool>(type: "INTEGER", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "TEXT", nullable: false)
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
