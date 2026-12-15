import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { readReviewInvitation, reviewInvitationsEnabled, submitInvitedReview } from "../../services/product-review-invitations";

const submissionSchema = z.object({
  token: z.string().max(556),
  rating: z.number().int().min(1).max(5),
  content: z.string().trim().min(1).max(2000),
}).strict();

// Browsers preserve the invitation fragment across this redirect.
export async function GET(_req: MedusaRequest, res: MedusaResponse): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.redirect(302, new URL("/reviews", process.env.PRODUCT_REVIEWS_PUBLIC_ORIGIN || "https://www.jardinbotanica.com").toString());
}

export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  if (!reviewInvitationsEnabled()) {
    res.status(404).json({ message: "Review invitations are unavailable." });
    return;
  }

  const submission = submissionSchema.safeParse(req.body);
  if (!submission.success) {
    res.status(400).json({ message: "Choose a star rating and enter a review of up to 2,000 characters." });
    return;
  }
  const item = readReviewInvitation(submission.data.token);
  if (!item) {
    res.status(403).json({ message: "This review link is invalid or has expired." });
    return;
  }

  const status = await submitInvitedReview(req.scope, item, submission.data.rating, submission.data.content);
  if (status === "used") {
    res.status(409).json({ message: "A review has already been submitted for this item." });
    return;
  }
  if (status === "unavailable") {
    res.status(404).json({ message: "This order item is no longer available for review." });
    return;
  }
  res.status(201).json({ status: "pending", message: "Thank you. Your review is awaiting approval." });
}
