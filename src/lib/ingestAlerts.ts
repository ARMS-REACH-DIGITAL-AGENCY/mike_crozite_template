import "server-only";
import { lookupGHLContactByEmail, sendGHLEmail } from "@/lib/gohighlevel";

const MAX_ERROR_LENGTH = 500;

export type IngestAlertPayload = {
  event:
    | "yatstats_ingest_failed"
    | "yatstats_ingest_recovered"
    | "yatstats_ingest_stale"
    | "yatstats_identity_review";
  job: string;
  occurredAt: string;
  environment: string;
  consecutiveFailures?: number | null;
  lastSuccessAt?: string | null;
  error?: string | null;
  details?: Record<string, unknown>;
};

function sanitizeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error || "Unknown ingest failure");
  // Never forward a PostgreSQL URL or password to an operations webhook.
  return message
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[redacted database url]")
    .replace(/password\s*=\s*[^\s,;]+/gi, "password=[redacted]")
    .slice(0, MAX_ERROR_LENGTH);
}

export function getIngestAlertWebhookUrl(): string | null {
  const value = process.env.INGEST_ALERT_WEBHOOK_URL?.trim();
  return value || null;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function sendIngestAlert(payload: Omit<IngestAlertPayload, "environment">): Promise<void> {
  const environment = process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown";
  const message = { ...payload, environment, error: payload.error ? sanitizeError(payload.error) : null };
  // The owner must receive a direct email even when the optional ARMS
  // webhook is missing or fails. Never silently treat missing configuration
  // as successful notification. Preview jobs must not email the owner.
  const webhookUrl = getIngestAlertWebhookUrl();
  let webhookDelivered = false;
  if (webhookUrl) {
    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(message),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error("Ingest alert webhook HTTP " + response.status);
      webhookDelivered = true;
    } catch (error) {
      console.error("[ingest-alert] webhook delivery failed", sanitizeError(error));
    }
  }
  if (environment !== "production") {
    if (!webhookDelivered) throw new Error("Nonproduction ingest alert webhook unavailable");
    return;
  }
  const recipient = "pete@yatstats.com";
  const contactId = await lookupGHLContactByEmail(recipient);
  if (!contactId) throw new Error("Owner alert contact not found: " + recipient);
  const subject = "YAT?STATS OPERATIONS: " + payload.event + " - " + payload.job;
  const html = "<h2>" + escapeHtml(subject) + "</h2><p>" +
    escapeHtml(message.error || "Job status changed") + "</p><p>Occurred: " +
    escapeHtml(payload.occurredAt) + "<br>Consecutive failures: " +
    escapeHtml(payload.consecutiveFailures) + "<br>Last success: " +
    escapeHtml(payload.lastSuccessAt) + "</p><pre>" +
    escapeHtml(JSON.stringify(payload.details ?? {}, null, 2).slice(0, 12000)) + "</pre>";
  const sent = await sendGHLEmail(contactId, subject, html);
  if (!sent) throw new Error("Owner ingest alert email delivery rejected");
  console.info("[ingest-alert] owner email accepted", { job: payload.job, event: payload.event, webhookDelivered });
}

export { sanitizeError };
