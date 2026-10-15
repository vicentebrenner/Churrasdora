using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class LigarAgendaPorPadraoNoConvite : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("UPDATE \"Resultados\" SET \"ConviteOpcoes\" = 19 WHERE \"ConviteOpcoes\" = 3;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("UPDATE \"Resultados\" SET \"ConviteOpcoes\" = 3 WHERE \"ConviteOpcoes\" = 19;");
        }
    }
}
