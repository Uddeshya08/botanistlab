import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { createReviewInvitation, findDeliveredReviewItem, hasProductReview, reviewInvitationsEnabled } from "../../../../../../services/product-review-invitations";
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse): Promise<void> {
 res.setHeader("Cache-Control", "no-store");
 if (!reviewInvitationsEnabled()) { res.json({ links: [] }); return; }
 const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({ entity: "order", fields: ["id", "items.id"], filters: { id: req.params.id, customer_id: req.auth_context.actor_id } });
 const order = data[0];
 if (!order) { res.status(404).json({ message: "Order not found." }); return; }
 const links: Array<{title: string; url: string}> = [];
 for (const line of order.items ?? []) {
  if (!line) continue;
  const item = { order_id: order.id, order_line_item_id: line.id };
  const eligible = await findDeliveredReviewItem(req.scope, item);
  if (!eligible || await hasProductReview(req.scope, item)) continue;
  const { token } = createReviewInvitation(item);
  const url = new URL("/reviews", process.env.PRODUCT_REVIEWS_PUBLIC_ORIGIN || "https://www.jardinbotanica.com"); url.hash = token;
  links.push({title: eligible.title, url: url.toString()});
 }
 res.json({ links });
}
