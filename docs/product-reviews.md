# Product review pilot

The backend uses Lambda Curry Product Reviews 1.3.0 on Medusa 2.8.8. The enhanced fork in the [Medusa integration guide](https://medusajs.com/integrations/@blegaut-product-reviews-enhanced) requires a newer Medusa release.

```text
Medusa records delivery → Staff creates and emails the link manually
  → Customer submits a rating and comment → Pending in Medusa Admin
  → Staff approves or flags the review
```

## Send a test invitation from PowerShell

For manual emails, open an order in Medusa Admin and find **Product review invitations**.
Click **Generate review link** beside an item, then **Copy review link** and paste
the full link into your email to the displayed recipient. The backend checks
delivery and existing reviews before issuing a link. If clipboard access is
unavailable, select the displayed URL and copy it manually. No email is sent by
these buttons.

Pick an item from an order whose full item quantity is marked delivered in Medusa. Use Medusa’s `order_…` ID, rather than the order number shown to customers.

```powershell
$reviewBackend = 'https://app.jardinbotanica.com'
$reviewOrderId = 'order_REPLACE_ME'
$reviewCredential = Get-Credential -Message 'Enter your Medusa staff email and password'
$reviewLogin = Invoke-RestMethod -Method Post -Uri "$reviewBackend/auth/user/emailpass" `
  -ContentType 'application/json' `
  -Body (@{ email = $reviewCredential.UserName; password = $reviewCredential.GetNetworkCredential().Password } | ConvertTo-Json)
$reviewHeaders = @{ Authorization = "Bearer $($reviewLogin.token)" }

# Find the ordli_… ID of the item you want the customer to review.
$reviewOrder = Invoke-RestMethod -Uri "$reviewBackend/admin/orders/${reviewOrderId}?fields=id,email,*items" -Headers $reviewHeaders
$reviewOrder.order.items | Select-Object id, title, quantity

$reviewItemId = 'ordli_REPLACE_ME'
$reviewInvite = Invoke-RestMethod -Method Post -Uri "$reviewBackend/admin/review-invitations" `
  -Headers $reviewHeaders -ContentType 'application/json' `
  -Body (@{ order_id = $reviewOrderId; order_line_item_id = $reviewItemId } | ConvertTo-Json)
$reviewInvite | Select-Object recipient_email, product_title, review_url, expires_at
```

1. Send the full `review_url` to the returned recipient. Keep the part after `#`. The link expires after 14 days and can submit one review for the item.
2. Open the link in a browser without signing into Medusa Admin. Select 1–5 stars, enter a review, and submit. The confirmation says the review is awaiting approval.
3. In Medusa Admin, open the product and find **Product Reviews**. Confirm the new review is **Pending**, then choose **Mark as approved** or **Flagged**.

The pilot does not send emails or show reviews on the storefront. Approving a review changes its status in Medusa for future storefront use.

## Deployment

The production stack enables `PRODUCT_REVIEW_INVITATIONS_ENABLED` and uses `https://www.jardinbotanica.com/reviews` for invitation links. The backend container applies only the plugin’s migrations before starting Medusa. It uses `PRODUCT_REVIEW_SIGNING_SECRET` to sign links, with compatibility for existing non-placeholder `JWT_SECRET` configurations. Set `PRODUCT_REVIEW_INVITATIONS_ENABLED=false` on the service to pause issuing and accepting invitations while keeping saved reviews available to staff.

The storefront hosts the themed review form and proxies submissions to the backend. Existing backend invitation links redirect to the storefront, preserving the token fragment. Authenticated account orders and order details offer review links only for delivered, unreviewed items owned by that customer. Deploy both repositories for this change.

The startup migration runner uses only the review plugin's migration directory
and verifies its four tables in the configured schema. Migration errors fail the
startup check instead of being logged as a successful run. It does not run other
modules' migrations or repair migration history automatically.

If logs report `relation "public.product_review" does not exist`, the review
schema is missing. After deploying the corrected runner, check startup logs for
`Product review schema verified`. If migration fails, inspect that exception;
do not mark migrations as applied or remove migration history to bypass it.

For PostgreSQL servers without SSL, configure `PGSSLMODE=disable` in the existing
Docker secret (or `sslmode=disable` in `DATABASE_URL`). The review migration
runner honors that explicit setting. SSL is not disabled by default.

Production uses the external `PGSSLMODE_DISABLE` secret, mounted as `PGSSLMODE`.
Review invitation signing uses `PRODUCT_REVIEW_SIGNING_SECRET` independently of
authentication. Before deploying the stack for the first time with this secret,
create it on the Swarm manager:

```sh
openssl rand -hex 32 | docker secret create PRODUCT_REVIEW_SIGNING_SECRET -
```

Keep this secret stable: replacing it invalidates previously issued review
links. If no dedicated secret is configured, existing installations can still
use their configured non-placeholder `JWT_SECRET`. The authentication secret
does not need to change when enabling dedicated review signing.
