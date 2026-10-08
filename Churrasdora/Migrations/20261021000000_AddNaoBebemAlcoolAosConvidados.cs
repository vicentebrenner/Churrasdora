using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddNaoBebemAlcoolAosConvidados : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "NaoBebemAlcool",
                table: "Convidados",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.Sql("UPDATE \"Convidados\" SET \"NaoBebemAlcool\" = \"AdultosSemAlcool\", \"Homens\" = \"Homens\" + \"AdultosSemAlcool\"");

            migrationBuilder.DropColumn(
                name: "AdultosSemAlcool",
                table: "Convidados");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "AdultosSemAlcool",
                table: "Convidados",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.Sql("UPDATE \"Convidados\" SET \"AdultosSemAlcool\" = LEAST(\"NaoBebemAlcool\", \"Homens\"), \"Homens\" = \"Homens\" - LEAST(\"NaoBebemAlcool\", \"Homens\")");

            migrationBuilder.DropColumn(
                name: "NaoBebemAlcool",
                table: "Convidados");
        }
    }
}
