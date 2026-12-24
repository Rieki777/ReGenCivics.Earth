/**
 * Shared read of a sendEmail result.
 * A letter counts as sent only when Resend returned an id.
 * Hold, the hourly cap, and provider errors return id null and must stay retryable.
 */

export type EmailSendStatus = "sent" | "held" | "rate_limited" | "provider_error";

export function providerAccepted(result: { id?: string | null } | null | undefined): boolean {
  return typeof result?.id === "string" && result.id.length > 0;
}

/**
 * True when the provider will never take this letter because of the address it
 * is going to: malformed, or one it refuses to write to. Trying again gives the
 * same answer. It names the `to` field in those (400 and 422). Everything else
 * stays worth another try: its limits, its own faults, and what is wrong on our
 * side, such as the key or the sending domain.
 */
export function addressRefused(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { statusCode, message } = error as { statusCode?: number | null; message?: string };
  return (statusCode === 400 || statusCode === 422) && /[`'"]to[`'"]/.test(message ?? "");
}

/**
 * Legacy scheduled_emails row after one attempt.
 * rate_limited stays pending so the next minute can retry.
 * Anything else with no Resend id is failed. sendEmail does not throw.
 */
export function scheduledEmailNextStatus(result: {
  id?: string | null;
  status?: string;
}): "pending" | "sent" | "failed" {
  if (result.status === "rate_limited") return "pending";
  if (providerAccepted(result)) return "sent";
  return "failed";
}
