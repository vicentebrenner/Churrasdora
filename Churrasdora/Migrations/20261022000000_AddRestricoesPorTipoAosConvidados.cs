using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddRestricoesPorTipoAosConvidados : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "NaoBebemHomens",
                table: "Convidados",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "NaoBebemMulheres",
                table: "Convidados",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "NaoComemCarneHomens",
                table: "Convidados",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "NaoComemCarneMulheres",
                table: "Convidados",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "NaoComemCarneCriancas",
                table: "Convidados",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.Sql("UPDATE \"Convidados\" SET \"NaoBebemHomens\" = LEAST(\"NaoBebemAlcool\", \"Homens\"), \"NaoBebemMulheres\" = \"NaoBebemAlcool\" - LEAST(\"NaoBebemAlcool\", \"Homens\"), \"NaoComemCarneHomens\" = LEAST(\"NaoComemCarne\", \"Homens\"), \"NaoComemCarneMulheres\" = LEAST(\"NaoComemCarne\" - LEAST(\"NaoComemCarne\", \"Homens\"), \"Mulheres\"), \"NaoComemCarneCriancas\" = \"NaoComemCarne\" - LEAST(\"NaoComemCarne\", \"Homens\") - LEAST(\"NaoComemCarne\" - LEAST(\"NaoComemCarne\", \"Homens\"), \"Mulheres\")");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "NaoBebemHomens",
                table: "Convidados");

            migrationBuilder.DropColumn(
                name: "NaoBebemMulheres",
                table: "Convidados");

            migrationBuilder.DropColumn(
                name: "NaoComemCarneHomens",
                table: "Convidados");

            migrationBuilder.DropColumn(
                name: "NaoComemCarneMulheres",
                table: "Convidados");

            migrationBuilder.DropColumn(
                name: "NaoComemCarneCriancas",
                table: "Convidados");
        }
    }
}
