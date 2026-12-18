import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { Button, Container, Heading, Input, Text } from "@medusajs/ui";
import { useState } from "react";

type Invitation = {
  review_url: string;
  recipient_email: string;
  expires_at: string;
};

function ReviewLink({ orderId, itemId, title }: { orderId: string; itemId: string; title: string }) {
  const [invitation, setInvitation] = useState<Invitation>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function generate(): Promise<void> {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/admin/review-invitations", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId, order_line_item_id: itemId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to generate a review link.");
      setInvitation(data);
      setMessage("Review link ready to copy.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to generate a review link. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(): Promise<void> {
    if (!invitation) return;
    if (Date.parse(invitation.expires_at) <= Date.now()) {
      setInvitation(undefined);
      setMessage("This link has expired. Generate a new link.");
      return;
    }
    try {
      await navigator.clipboard.writeText(invitation.review_url);
      setMessage("Review link copied.");
    } catch {
      setMessage("Select and copy the link below manually.");
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-ui-border-base pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Text weight="plus">{title}</Text>
        {invitation ? (
          <Button variant="secondary" size="small" onClick={copy}>Copy review link</Button>
        ) : (
          <Button variant="secondary" size="small" disabled={busy} onClick={generate}>
            {busy ? "Generating…" : "Generate review link"}
          </Button>
        )}
      </div>
      {invitation && (
        <>
          <Input aria-label={`Review link for ${title}`} value={invitation.review_url} readOnly onFocus={(event) => event.currentTarget.select()} />
          <Text size="small" className="text-ui-fg-subtle">
            Send to {invitation.recipient_email}. Expires {new Date(invitation.expires_at).toLocaleString()}.
          </Text>
        </>
      )}
      <Text size="small" role="status">{message}</Text>
    </div>
  );
}

const OrderReviewLinks = ({ data: order }: DetailWidgetProps<AdminOrder>) => (
  <Container className="flex flex-col gap-4">
    <Heading level="h2">Product review invitations</Heading>
    <Text size="small" className="text-ui-fg-subtle">
      Generate a link for a delivered item, then copy it into your email to the customer.
      Each link expires after 14 days. Items that already have a review cannot receive another.
    </Text>
    {order.items?.map((item) => (
      <ReviewLink key={`${order.id}:${item.id}`} orderId={order.id} itemId={item.id} title={item.title} />
    ))}
  </Container>
);

export const config = defineWidgetConfig({ zone: "order.details.after" });
export default OrderReviewLinks;
