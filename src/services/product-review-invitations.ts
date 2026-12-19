import { createHmac, timingSafeEqual } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "zod";

const INVITATION_LIFETIME_SECONDS = 14 * 24 * 60 * 60;

export const reviewItemSchema = z.object({
  order_id: z.string().regex(/^order_[A-Za-z0-9]+$/).max(80),
  order_line_item_id: z.string().regex(/^ordli_[A-Za-z0-9]+$/).max(80),
}).strict();

type ReviewItem = z.infer<typeof reviewItemSchema>;
const claimsSchema = reviewItemSchema.extend({ expires: z.number().int() });

type ReviewOrder = {
  id: string;
  email?: string | null;
  status: string;
  items: Array<{ id: string; product_id?: string | null; title: string; quantity: number }>;
  fulfillments?: Array<{
    delivered_at?: string | Date | null;
    canceled_at?: string | Date | null;
    items?: Array<{ line_item_id: string; quantity: number }>;
  }>;
};

export function reviewInvitationsEnabled(): boolean {
  return process.env.PRODUCT_REVIEW_INVITATIONS_ENABLED === "true";
}

function signature(payload: string): Buffer {
  const dedicatedSecret = process.env.PRODUCT_REVIEW_SIGNING_SECRET;
  if (dedicatedSecret !== undefined && dedicatedSecret.trim().length < 32) {
    throw new Error("PRODUCT_REVIEW_SIGNING_SECRET must contain at least 32 characters.");
  }
  const secret = dedicatedSecret ?? process.env.JWT_SECRET;
  if (!secret || secret === "supersecret") {
    throw new Error("Configure PRODUCT_REVIEW_SIGNING_SECRET to generate review invitations.");
  }
  return createHmac("sha256", secret).update("jardin-product-review:v1:").update(payload).digest();
}

export function createReviewInvitation(item: ReviewItem): { token: string; expiresAt: string } {
  const expires = Math.floor(Date.now() / 1000) + INVITATION_LIFETIME_SECONDS;
  const payload = Buffer.from(JSON.stringify({ ...item, expires })).toString("base64url");
  return {
    token: `${payload}.${signature(payload).toString("base64url")}`,
    expiresAt: new Date(expires * 1000).toISOString(),
  };
}

export function readReviewInvitation(token: string): ReviewItem | null {
  if (!/^[A-Za-z0-9_-]{1,512}\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [payload, supplied] = token.split(".");
  const expected = signature(payload);
  const actual = Buffer.from(supplied, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  try {
    const checked = claimsSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    if (!checked.success || checked.data.expires <= Math.floor(Date.now() / 1000)) return null;
    const { order_id, order_line_item_id } = checked.data;
    return { order_id, order_line_item_id };
  } catch {
    return null;
  }
}

export async function findDeliveredReviewItem(scope: MedusaContainer, item: ReviewItem) {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY);
  const { data } = await query.graph({
    entity: "order",
    fields: [
      "id", "status", "email", "items.*",
      "fulfillments.delivered_at", "fulfillments.canceled_at",
      "fulfillments.items.line_item_id", "fulfillments.items.quantity",
    ],
    filters: { id: item.order_id },
  });
  const order = data[0] as ReviewOrder | undefined;
  const line = order?.items.find((entry) => entry.id === item.order_line_item_id);
  if (!order?.email || order.status === "canceled" || !line?.product_id) return null;

  const deliveredQuantity = (order.fulfillments ?? [])
    .filter((fulfillment) => fulfillment.delivered_at && !fulfillment.canceled_at)
    .flatMap((fulfillment) => fulfillment.items ?? [])
    .filter((entry) => entry.line_item_id === line.id)
    .reduce((sum, entry) => sum + Number(entry.quantity), 0);
  if (!(deliveredQuantity >= Number(line.quantity) && deliveredQuantity > 0)) return null;
  return { email: order.email, title: line.title };
}

export async function hasProductReview(scope: MedusaContainer, item: ReviewItem): Promise<boolean> {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product_review",
    fields: ["id"],
    filters: item,
    pagination: { take: 1, skip: 0 },
  });
  return data.length > 0;
}

export async function submitInvitedReview(
  scope: MedusaContainer, item: ReviewItem, rating: number, content: string
): Promise<"submitted" | "used" | "unavailable"> {
  const pg = scope.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  return pg.transaction(async (transaction) => {
    // Serialize submissions for the same item even across backend replicas.
    await transaction.raw("select pg_advisory_xact_lock(hashtextextended(?, 0))", [
      `product-review:${item.order_line_item_id}`,
    ]);
    if (await hasProductReview(scope, item)) return "used";
    if (!(await findDeliveredReviewItem(scope, item))) return "unavailable";

    // The plugin publishes compiled workflow files without TypeScript declarations.
    const { upsertProductReviewsWorkflow } =
      require("@lambdacurry/medusa-product-reviews/workflows/upsert-product-reviews");
    await upsertProductReviewsWorkflow(scope).run({
      input: { reviews: [{ ...item, rating, content, images: [] }] },
    });
    return "submitted";
  });
}
