import { randomBytes } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { readReviewInvitation, reviewInvitationsEnabled, submitInvitedReview } from "../../services/product-review-invitations";

const submissionSchema = z.object({
  token: z.string().max(556),
  rating: z.number().int().min(1).max(5),
  content: z.string().trim().min(1).max(2000),
}).strict();

export async function GET(_req: MedusaRequest, res: MedusaResponse): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!reviewInvitationsEnabled()) {
    res.status(404).type("text/plain").send("Review invitations are unavailable.");
    return;
  }

  const nonce = randomBytes(18).toString("base64");
  res.setHeader("Content-Security-Policy",
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'`
  );
  res.status(200).type("html").send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Write a review | Jardin Botanica</title>
  <style nonce="${nonce}">
    body { margin: 0; background: #f8f6ef; color: #242a22; font: 1rem/1.55 system-ui, sans-serif; }
    main { max-width: 34rem; margin: 3rem auto; padding: 0 1.25rem; }
    h1 { font: 2.5rem/1.15 Georgia, serif; margin: .5rem 0 1rem; }
    fieldset { border: 0; padding: 0; margin: 0 0 1rem; }
    legend, label[for="content"] { font-weight: 600; }
    .ratings { display: flex; flex-wrap: wrap; gap: .65rem; margin-top: .5rem; }
    textarea { display: block; box-sizing: border-box; width: 100%; margin: .4rem 0 1rem; padding: .65rem; font: inherit; }
    button { background: #293a2b; color: white; border: 0; padding: .7rem 1rem; font: inherit; cursor: pointer; }
    button:disabled { opacity: .65; cursor: default; }
  </style>
</head>
<body>
<main>
  <p>Jardin Botanica</p>
  <h1>Write a product review</h1>
  <p>Share your experience with the product from your invitation.</p>
  <form hidden>
    <fieldset>
      <legend>Star rating</legend>
      <div class="ratings">
        ${[1, 2, 3, 4, 5].map((star) => `<label><input type="radio" name="rating" value="${star}" required> ${star} ★</label>`).join("")}
      </div>
    </fieldset>
    <label for="content">Your review</label>
    <textarea id="content" name="content" rows="6" maxlength="2000" required></textarea>
    <button type="submit">Submit review</button>
  </form>
  <p id="result" role="status"></p>
  <noscript>This form needs JavaScript. Please enable it and reopen your review link.</noscript>
</main>
<script nonce="${nonce}">
  const token = location.hash.slice(1);
  const form = document.querySelector("form");
  const result = document.getElementById("result");
  if (!token) {
    result.textContent = "Please open the full review link from your invitation.";
  } else {
    form.hidden = false;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector("button");
      button.disabled = true;
      result.textContent = "Submitting your review…";
      try {
        const fields = new FormData(form);
        const response = await fetch("/reviews", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, rating: Number(fields.get("rating")), content: fields.get("content") }),
        });
        const data = await response.json();
        result.textContent = data.message || "Please try again.";
        if (response.ok || response.status === 409) {
          form.hidden = true;
          history.replaceState(null, "", location.pathname);
        }
      } catch {
        result.textContent = "We couldn’t submit your review right now. Please try again.";
      } finally {
        button.disabled = false;
      }
    });
  }
</script>
</body>
</html>`);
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
