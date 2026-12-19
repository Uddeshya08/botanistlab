jest.mock("@medusajs/framework/utils", () => ({
  loadDatabaseConfig: jest.fn(() => ({ schema: "public" })),
  mikroOrmCreateConnection: jest.fn(),
}));

import { mikroOrmCreateConnection } from "@medusajs/framework/utils";
import { migrateProductReviews } from "../../scripts/migrate-product-reviews";

const previousUrl = process.env.DATABASE_URL;
beforeEach(() => {
  jest.clearAllMocks();
  process.env.DATABASE_URL = "postgres://unused/test";
});
afterAll(() => {
  if (previousUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = previousUrl;
});

function connection() {
  const up = jest.fn().mockResolvedValue([]);
  const execute = jest.fn().mockResolvedValue([{ table_name: "present" }]);
  const close = jest.fn().mockResolvedValue(undefined);
  (mikroOrmCreateConnection as jest.Mock).mockResolvedValue({
    getMigrator: () => ({ up }), em: { getConnection: () => ({ execute }) }, close,
  });
  return { up, execute, close };
}

it("runs only the review migrations and verifies all four tables on an up-to-date database", async () => {
  const { execute, close } = connection();
  await migrateProductReviews();
  expect(mikroOrmCreateConnection).toHaveBeenCalledWith(
    { schema: "public" }, [], expect.stringMatching(/product-review[/\\]migrations$/)
  );
  expect(execute).toHaveBeenCalledTimes(4);
  expect(execute).toHaveBeenCalledWith("select to_regclass(?) as table_name", ['"public"."product_review"']);
  expect(close).toHaveBeenCalledWith(true);
});

it("propagates migration failures and closes the connection", async () => {
  const { up, execute, close } = connection();
  up.mockRejectedValue(new Error("migration failed"));
  await expect(migrateProductReviews()).rejects.toThrow("migration failed");
  expect(execute).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledWith(true);
});

it("rejects success when migration history is up to date but a review table is missing", async () => {
  const { execute, close } = connection();
  execute.mockResolvedValue([{ table_name: null }]);
  await expect(migrateProductReviews()).rejects.toThrow("public.product_review is missing");
  expect(close).toHaveBeenCalledWith(true);
});
