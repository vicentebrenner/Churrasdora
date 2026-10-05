using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddCombosPredefinidos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CombosPredefinidos",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Nome = table.Column<string>(type: "text", nullable: false),
                    Ordem = table.Column<int>(type: "integer", nullable: false),
                    UsuarioId = table.Column<string>(type: "text", nullable: true),
                    CortesBovinos = table.Column<int[]>(type: "integer[]", nullable: false),
                    CortesSuinos = table.Column<int[]>(type: "integer[]", nullable: false),
                    CortesFrango = table.Column<int[]>(type: "integer[]", nullable: false),
                    CortesCordeiro = table.Column<int[]>(type: "integer[]", nullable: false),
                    Petiscos = table.Column<int[]>(type: "integer[]", nullable: false),
                    Bebidas = table.Column<int[]>(type: "integer[]", nullable: false),
                    ItensExtras = table.Column<int[]>(type: "integer[]", nullable: false),
                    Molhos = table.Column<int[]>(type: "integer[]", nullable: false),
                    Temperos = table.Column<int[]>(type: "integer[]", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CombosPredefinidos", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CombosPredefinidos_AspNetUsers_UsuarioId",
                        column: x => x.UsuarioId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CombosPredefinidos_UsuarioId",
                table: "CombosPredefinidos",
                column: "UsuarioId");

            migrationBuilder.Sql(@"INSERT INTO ""CombosPredefinidos"" (""Id"", ""Nome"", ""Ordem"", ""UsuarioId"", ""CortesBovinos"", ""CortesSuinos"", ""CortesFrango"", ""CortesCordeiro"", ""Petiscos"", ""Bebidas"", ""ItensExtras"", ""Molhos"", ""Temperos"", ""DataCriacao"")
                VALUES ('7c0b5a10-0000-4000-8000-000000000001', 'Clássico gaúcho', 1, NULL, ARRAY[0,5,2]::integer[], ARRAY[]::integer[], ARRAY[]::integer[], ARRAY[]::integer[], ARRAY[14,0,4,5]::integer[], ARRAY[0,2,1]::integer[], ARRAY[0,1,2,3]::integer[], ARRAY[2,1]::integer[], ARRAY[0]::integer[], NOW() AT TIME ZONE 'UTC');");

            migrationBuilder.Sql(@"INSERT INTO ""CombosPredefinidos"" (""Id"", ""Nome"", ""Ordem"", ""UsuarioId"", ""CortesBovinos"", ""CortesSuinos"", ""CortesFrango"", ""CortesCordeiro"", ""Petiscos"", ""Bebidas"", ""ItensExtras"", ""Molhos"", ""Temperos"", ""DataCriacao"")
                VALUES ('7c0b5a10-0000-4000-8000-000000000002', 'Churrasco simples', 2, NULL, ARRAY[3]::integer[], ARRAY[]::integer[], ARRAY[0,1]::integer[], ARRAY[]::integer[], ARRAY[14,5,4,12]::integer[], ARRAY[2,1,0]::integer[], ARRAY[0,1,2]::integer[], ARRAY[2]::integer[], ARRAY[0]::integer[], NOW() AT TIME ZONE 'UTC');");

            migrationBuilder.Sql(@"INSERT INTO ""CombosPredefinidos"" (""Id"", ""Nome"", ""Ordem"", ""UsuarioId"", ""CortesBovinos"", ""CortesSuinos"", ""CortesFrango"", ""CortesCordeiro"", ""Petiscos"", ""Bebidas"", ""ItensExtras"", ""Molhos"", ""Temperos"", ""DataCriacao"")
                VALUES ('7c0b5a10-0000-4000-8000-000000000003', 'Só carne', 3, NULL, ARRAY[0,1,2,5,9]::integer[], ARRAY[]::integer[], ARRAY[]::integer[], ARRAY[]::integer[], ARRAY[0]::integer[], ARRAY[0,1]::integer[], ARRAY[0]::integer[], ARRAY[]::integer[], ARRAY[0]::integer[], NOW() AT TIME ZONE 'UTC');");

            migrationBuilder.Sql(@"INSERT INTO ""CombosPredefinidos"" (""Id"", ""Nome"", ""Ordem"", ""UsuarioId"", ""CortesBovinos"", ""CortesSuinos"", ""CortesFrango"", ""CortesCordeiro"", ""Petiscos"", ""Bebidas"", ""ItensExtras"", ""Molhos"", ""Temperos"", ""DataCriacao"")
                VALUES ('7c0b5a10-0000-4000-8000-000000000004', 'Completo com bebidas', 4, NULL, ARRAY[0,1,5]::integer[], ARRAY[0]::integer[], ARRAY[0,2]::integer[], ARRAY[]::integer[], ARRAY[14,0,4,6,9]::integer[], ARRAY[0,2,3,1,4]::integer[], ARRAY[0,1,2,3,4]::integer[], ARRAY[2,1,0]::integer[], ARRAY[0,1]::integer[], NOW() AT TIME ZONE 'UTC');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CombosPredefinidos");
        }
    }
}
