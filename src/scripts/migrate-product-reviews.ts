import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { dirname, join } from "node:path";

async function migrateProductReviews(): Promise<void> {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required to migrate product reviews.");

  // Only the plugin's own migrations are applied during this rollout.
  await MedusaModule.migrateUp({
    moduleKey: "product_review",
    modulePath: join(
      dirname(require.resolve("@lambdacurry/medusa-product-reviews/package.json")),
      ".medusa/server/src/modules/product-review"
    ),
    options: { database: { clientUrl: process.env.DATABASE_URL } },
  });
}

migrateProductReviews().then(
  () => process.exit(0),
  (error) => {
    console.error("Product review migrations failed:", error.message);
    process.exit(1);
  }
);
