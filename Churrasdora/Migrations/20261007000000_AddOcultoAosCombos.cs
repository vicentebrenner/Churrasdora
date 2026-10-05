using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddOcultoAosCombos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "Oculto",
                table: "CombosPredefinidos",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "CombosOcultosUsuario",
                columns: table => new
                {
                    UsuarioId = table.Column<string>(type: "text", nullable: false),
                    ComboId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CombosOcultosUsuario", x => new { x.UsuarioId, x.ComboId });
                    table.ForeignKey(
                        name: "FK_CombosOcultosUsuario_AspNetUsers_UsuarioId",
                        column: x => x.UsuarioId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CombosOcultosUsuario_CombosPredefinidos_ComboId",
                        column: x => x.ComboId,
                        principalTable: "CombosPredefinidos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CombosOcultosUsuario_ComboId",
                table: "CombosOcultosUsuario",
                column: "ComboId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CombosOcultosUsuario");

            migrationBuilder.DropColumn(
                name: "Oculto",
                table: "CombosPredefinidos");
        }
    }
}
