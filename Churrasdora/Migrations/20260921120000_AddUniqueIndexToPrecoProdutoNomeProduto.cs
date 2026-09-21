using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    /// <inheritdoc />
    public partial class AddUniqueIndexToPrecoProdutoNomeProduto : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // PrecoProdutoRepository trata NomeProduto como chave de negócio em todo
            // upsert/leitura (SalvarOuAtualizar, ObterPrecoAtual, DefinirPrecoManual, Remover) --
            // esse índice único só torna essa invariante explícita em schema. Confirmado ao vivo
            // (2026-09-21, via pg_stat_user_tables + query de duplicatas) que a tabela tem só 97
            // linhas e zero duplicatas de NomeProduto hoje.
            migrationBuilder.CreateIndex(
                name: "IX_PrecosProdutos_NomeProduto",
                table: "PrecosProdutos",
                column: "NomeProduto",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_PrecosProdutos_NomeProduto",
                table: "PrecosProdutos");
        }
    }
}
