import { loadDatabaseConfig, mikroOrmCreateConnection } from "@medusajs/framework/utils";
import { dirname, join } from "node:path";

export async function migrateProductReviews(): Promise<void> {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required to migrate product reviews.");

  const migrationsPath = join(
    dirname(require.resolve("@lambdacurry/medusa-product-reviews/package.json")),
    ".medusa/server/src/modules/product-review/migrations"
  );
  const database = loadDatabaseConfig("product_review", {
    database: { clientUrl: process.env.DATABASE_URL },
  });
  // Medusa's standalone module config assumes SSL for non-localhost URLs,
  // overriding pg's PGSSLMODE setting. Respect an explicit non-SSL deployment.
  const sslMode = new URL(process.env.DATABASE_URL).searchParams.get("sslmode")
    ?? process.env.PGSSLMODE;
  if (sslMode?.toLowerCase() === "disable") {
    database.driverOptions = {
      ...database.driverOptions,
      connection: { ...database.driverOptions?.connection, ssl: false },
    };
  }
  const orm = await mikroOrmCreateConnection(database, [], migrationsPath);
  try {
    // The module convenience runner logs migration failures without rethrowing.
    // Use the migrator directly so a failed migration cannot look successful.
    const applied = await orm.getMigrator().up();
    const schema = database.schema || "public";
    for (const table of ["product_review", "product_review_image", "product_review_response", "product_review_stats"]) {
      const qualifiedName = [schema, table].map((part) => `"${part.replace(/"/g, '""')}"`).join(".");
      const rows = await orm.em.getConnection().execute<{ table_name: string | null }[]>(
        "select to_regclass(?) as table_name", [qualifiedName]
      );
      if (!rows[0]?.table_name) {
        throw new Error(`Review schema verification failed: ${schema}.${table} is missing. Check review migration history before retrying.`);
      }
    }
    console.info(`Product review schema verified (${applied.length} migrations applied).`);
  } finally {
    await orm.close(true);
  }
}

if (require.main === module) migrateProductReviews().then(
  () => process.exit(0),
  (error) => {
    console.error("Product review migrations failed:", error.message);
    process.exit(1);
  }
);
