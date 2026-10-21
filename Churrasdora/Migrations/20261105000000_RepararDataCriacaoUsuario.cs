using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Churrasdora.Migrations
{
    public partial class RepararDataCriacaoUsuario : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $$
                BEGIN
                    IF NOT EXISTS (
                        SELECT 1 FROM information_schema.columns
                        WHERE table_schema = current_schema()
                          AND table_name = 'AspNetUsers' AND column_name = 'DataCriacao'
                    ) THEN
                        ALTER TABLE "AspNetUsers" ADD COLUMN IF NOT EXISTS "DataCriacao"
                            timestamp without time zone NOT NULL DEFAULT (now() AT TIME ZONE 'UTC');
                        ALTER TABLE "AspNetUsers" ALTER COLUMN "DataCriacao" DROP DEFAULT;
                    END IF;
                END $$;
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
        }
    }
}
