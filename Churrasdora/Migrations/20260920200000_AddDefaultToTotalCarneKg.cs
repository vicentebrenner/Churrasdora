using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddDefaultToTotalCarneKg : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Resultado.TotalCarneKg virou propriedade calculada em C# (soma ListaDeCompras),
            // deixou de ser uma coluna que o EF Core preenche no INSERT -- mas a coluna no banco
            // continua existindo e é NOT NULL sem valor padrão, então criar um churrasco novo
            // passou a estourar "null value in column violates not-null constraint" (achado em
            // produção, Sentry). Corrige dando um valor padrão de 0 pra coluna -- ela fica
            // órfã/não usada a partir de agora (nada mais escreve nela), só existe pra satisfazer
            // a constraint em linhas novas.
            migrationBuilder.AlterColumn<double>(
                name: "TotalCarneKg",
                table: "Resultados",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0,
                oldClrType: typeof(double),
                oldType: "double precision");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<double>(
                name: "TotalCarneKg",
                table: "Resultados",
                type: "double precision",
                nullable: false,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldDefaultValue: 0.0);
        }
    }
}
