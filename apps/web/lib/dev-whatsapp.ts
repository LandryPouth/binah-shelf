/**
 * The simulated WhatsApp outbox of development (story 11-02), from the browser through the site's
 * own origin: `GET /api/v1/dev/whatsapp` lists what the dev senders would have sent, `POST
 * /api/v1/dev/whatsapp/events` plays a status or a reply through the API's webhook rules. The API
 * answers 404 anywhere but development with `BINAH_DEV_ROUTES=1` in apps/api/.env (story 13-01),
 * and never sends a number in full.
 */
export type DevMessageStatus = "SENT" | "DELIVERED" | "READ" | "FAILED" | "SKIPPED" | (string & {});

export type DevMessage = {
  wamid: string;
  phoneMasked: string;
  /** `code` (epic 03), `text` (a reply to « STOP »), or a template name. */
  template: string;
  language: string;
  params: string[];
  at: string;
  status: DevMessageStatus;
};

export type DevEvent = { kind: "delivered" | "read" | "failed"; wamid: string } | { kind: "inbound"; wamid: string; text: string };

const OUTBOX = "/api/v1/dev/whatsapp";

/** The outbox, newest first; `null` when the API refuses or is away. */
export async function loadOutbox(fetcher: typeof fetch = fetch): Promise<DevMessage[] | null> {
  try {
    const res = await fetcher(OUTBOX, { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { messages?: DevMessage[] };
    return Array.isArray(body.messages) ? body.messages : null;
  } catch {
    return null;
  }
}

/** Plays one event; `false` when the API refused it. */
export async function playEvent(event: DevEvent, fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetcher(`${OUTBOX}/events`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
    });
    return res.ok;
  } catch {
    return false;
  }
}
