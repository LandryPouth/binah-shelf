"use client";

import { Badge } from "@binah/ui/components/badge";
import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Skeleton } from "@binah/ui/components/skeleton";
import { EmptyState, ErrorState } from "@binah/ui/components/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@binah/ui/components/table";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { type DevEvent, type DevMessage, loadOutbox, playEvent } from "@/lib/dev-whatsapp";

type Props = { load?: typeof loadOutbox; play?: typeof playEvent };

const STATUS_KEYS = ["SENT", "DELIVERED", "READ", "FAILED", "SKIPPED"] as const;

/**
 * The simulated outbox (story 11-02): each message the dev senders would have sent, its masked
 * number, its language and its last status, with the events Meta could send about it.
 */
export function DevWhatsAppOutbox({ load = loadOutbox, play = playEvent }: Props) {
  const t = useTranslations("devWhatsapp");
  const [messages, setMessages] = useState<DevMessage[] | null | undefined>(undefined);

  const refresh = useCallback(async () => setMessages(await load()), [load]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function send(event: DevEvent) {
    if (await play(event)) await refresh();
    else toast.error(t("refused"));
  }

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-6xl flex-col gap-6 px-4 py-8 desktop:px-8">
      <header className="flex flex-col gap-1">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{t("label")}</p>
        <h1 className="font-display text-2xl">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>
      {messages === undefined ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label={t("loading")}>
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-12 w-full" />
          ))}
        </div>
      ) : messages === null ? (
        <ErrorState title={t("errorTitle")} description={t("errorDescription")} retry={{ label: t("retry"), onClick: () => void refresh() }} />
      ) : messages.length === 0 ? (
        <EmptyState title={t("emptyTitle")} description={t("emptyDescription")} art="empty" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("number")}</TableHead>
              <TableHead>{t("status")}</TableHead>
              <TableHead>{t("message")}</TableHead>
              <TableHead>{t("language")}</TableHead>
              <TableHead>{t("play")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {messages.map((message) => (
              <OutboxRow key={message.wamid} message={message} send={send} />
            ))}
          </TableBody>
        </Table>
      )}
    </main>
  );
}

function OutboxRow({ message, send }: { message: DevMessage; send: (event: DevEvent) => Promise<void> }) {
  const t = useTranslations("devWhatsapp");
  const [reply, setReply] = useState("STOP");
  const known = (STATUS_KEYS as readonly string[]).includes(message.status);
  const status = known ? t(`statuses.${message.status as (typeof STATUS_KEYS)[number]}`) : message.status;
  const sent = message.status === "SENT" || message.status === "DELIVERED";
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap tabular-nums">{message.phoneMasked}</TableCell>
      {/* Second, so a phone sees it before the table scrolls sideways. */}
      <TableCell>
        <Badge variant={message.status === "FAILED" ? "destructive" : message.status === "READ" ? "default" : "secondary"}>{status}</Badge>
      </TableCell>
      <TableCell>
        <span className="font-medium">{message.template === "code" ? t("code") : message.template === "text" ? t("text") : message.template}</span>
        <span className="block max-w-md truncate text-sm text-muted-foreground">{message.params.join(" · ")}</span>
      </TableCell>
      <TableCell>{message.language ? <Badge variant="outline">{message.language.toUpperCase()}</Badge> : <span className="text-muted-foreground">—</span>}</TableCell>
      <TableCell>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={message.status !== "SENT"} onClick={() => void send({ kind: "delivered", wamid: message.wamid })}>
            {t("markDelivered")}
          </Button>
          <Button size="sm" variant="outline" disabled={!sent} onClick={() => void send({ kind: "read", wamid: message.wamid })}>
            {t("markRead")}
          </Button>
          <Button size="sm" variant="destructive" disabled={message.status !== "SENT"} onClick={() => void send({ kind: "failed", wamid: message.wamid })}>
            {t("markFailed")}
          </Button>
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (reply.trim()) void send({ kind: "inbound", wamid: message.wamid, text: reply.trim() });
            }}
          >
            <Input aria-label={t("replyLabel")} value={reply} maxLength={500} onChange={(event) => setReply(event.target.value)} className="h-8 w-28" />
            <Button size="sm" variant="ink" type="submit">
              {t("reply")}
            </Button>
          </form>
        </div>
      </TableCell>
    </TableRow>
  );
}
