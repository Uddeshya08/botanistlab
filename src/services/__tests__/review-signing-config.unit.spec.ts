import { randomBytes } from "node:crypto";
import { createReviewInvitation, readReviewInvitation } from "../product-review-invitations";

const originalJwt = process.env.JWT_SECRET;
const originalReviewSecret = process.env.PRODUCT_REVIEW_SIGNING_SECRET;
const item = { order_id: "order_test", order_line_item_id: "ordli_test" };

beforeEach(() => {
  process.env.JWT_SECRET = "supersecret";
  delete process.env.PRODUCT_REVIEW_SIGNING_SECRET;
});
afterAll(() => {
  if (originalJwt === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwt;
  if (originalReviewSecret === undefined) delete process.env.PRODUCT_REVIEW_SIGNING_SECRET;
  else process.env.PRODUCT_REVIEW_SIGNING_SECRET = originalReviewSecret;
});

it("creates and reads review invitations with a dedicated secret while leaving auth configuration unchanged", () => {
  process.env.PRODUCT_REVIEW_SIGNING_SECRET = randomBytes(32).toString("hex");
  const { token } = createReviewInvitation(item);
  expect(readReviewInvitation(token)).toEqual(item);
  expect(process.env.JWT_SECRET).toBe("supersecret");
});

it("retains compatibility with an existing configured JWT secret when no dedicated secret is supplied", () => {
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  expect(readReviewInvitation(createReviewInvitation(item).token)).toEqual(item);
});

it("requires review configuration when auth still uses the placeholder", () => {
  expect(() => createReviewInvitation(item)).toThrow("Configure PRODUCT_REVIEW_SIGNING_SECRET");
});

it.each(["", "short", " ".repeat(32)])("rejects an invalid dedicated secret rather than silently using the auth secret", (secret) => {
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  process.env.PRODUCT_REVIEW_SIGNING_SECRET = secret;
  expect(() => createReviewInvitation(item)).toThrow("at least 32 characters");
});
