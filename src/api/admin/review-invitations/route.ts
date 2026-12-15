import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  createReviewInvitation, findDeliveredReviewItem, hasProductReview, reviewInvitationsEnabled, reviewItemSchema,
} from "../../../services/product-review-invitations";

export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  if (!reviewInvitationsEnabled()) {
    res.status(404).json({ message: "Review invitations are unavailable." });
    return;
  }

  const item = reviewItemSchema.safeParse(req.body);
  if (!item.success) {
    res.status(400).json({ message: "Provide a Medusa order ID and order line item ID." });
    return;
  }

  const line = await findDeliveredReviewItem(req.scope, item.data);
  if (!line) {
    res.status(404).json({ message: "No eligible delivered item was found for this order." });
    return;
  }
  if (await hasProductReview(req.scope, item.data)) {
    res.status(409).json({ message: "This order item already has a review." });
    return;
  }

  const { token, expiresAt } = createReviewInvitation(item.data);
  const link = new URL("/reviews", process.env.PRODUCT_REVIEWS_PUBLIC_ORIGIN || "https://www.jardinbotanica.com");
  link.hash = token;
  res.status(201).json({
    review_url: link.toString(),
    recipient_email: line.email,
    product_title: line.title,
    expires_at: expiresAt,
  });
}
