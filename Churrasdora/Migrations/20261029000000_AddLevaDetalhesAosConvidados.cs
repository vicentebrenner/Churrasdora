using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddLevaDetalhesAosConvidados : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string[]>(
                name: "LevaDetalhes",
                table: "ConvidadosPendentes",
                type: "text[]",
                nullable: false,
                defaultValue: new string[0]);

            migrationBuilder.AddColumn<string[]>(
                name: "LevaDetalhes",
                table: "ConvidadosNomeados",
                type: "text[]",
                nullable: false,
                defaultValue: new string[0]);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "LevaDetalhes",
                table: "ConvidadosPendentes");

            migrationBuilder.DropColumn(
                name: "LevaDetalhes",
                table: "ConvidadosNomeados");
        }
    }
}
