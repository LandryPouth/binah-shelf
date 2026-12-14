import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DevMessage } from "@/lib/dev-whatsapp";
import { renderWithIntl } from "./intl";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { default: DevWhatsAppPage } = await import("@/app/[locale]/(dev)/dev/whatsapp/page.dev");
const { DevWhatsAppOutbox } = await import("@/app/[locale]/(dev)/dev/whatsapp/outbox");
const { loadOutbox, playEvent } = await import("@/lib/dev-whatsapp");

const MESSAGE: DevMessage = {
  wamid: "wamid.dev-msg-1",
  phoneMasked: "+237 6•• •• •• 12",
  template: "request_answered",
  language: "en",
  params: ["Page 237", "5,500 FCFA", "Le Monde s’effondre"],
  at: "2026-12-13T09:00:00.000Z",
  status: "SENT",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("the dev WhatsApp outbox (story 11-02)", () => {
  // « Marquer lu » plays the status, then the row reads « Lu »; the page is 404 in a production build.
  it("marks read", async () => {
    let status: DevMessage["status"] = "SENT";
    const load = vi.fn(async () => [{ ...MESSAGE, status }]);
    const play = vi.fn(async () => {
      status = "READ";
      return true;
    });
    renderWithIntl(<DevWhatsAppOutbox load={load} play={play} />);
    expect(await screen.findByText("Envoyé")).toBeInTheDocument();
    expect(screen.getByText("+237 6•• •• •• 12")).toBeInTheDocument();
    expect(screen.getByText("EN")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Marquer lu" }));
    expect(await screen.findByText("Lu")).toBeInTheDocument();
    expect(play).toHaveBeenCalledWith({ kind: "read", wamid: "wamid.dev-msg-1" });
    // Once read, nothing sends it back: « remis » and « échec » are off.
    expect(screen.getByRole("button", { name: "Marquer remis" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Échec 131026" })).toBeDisabled();

    vi.stubEnv("NODE_ENV", "production");
    expect(() => DevWhatsAppPage()).toThrow("NEXT_NOT_FOUND");
  });

  it("plays a reply from the message's number, never a number of its own", async () => {
    const play = vi.fn(async () => true);
    renderWithIntl(<DevWhatsAppOutbox load={async () => [MESSAGE]} play={play} />);
    fireEvent.change(await screen.findByLabelText("Réponse du numéro"), { target: { value: " ARRÊT " } });
    fireEvent.click(screen.getByRole("button", { name: "Répondre" }));
    await waitFor(() => expect(play).toHaveBeenCalledWith({ kind: "inbound", wamid: "wamid.dev-msg-1", text: "ARRÊT" }));
  });

  it("a refused event says so; an empty outbox and an absent API are drawn, never blank", async () => {
    const refused = renderWithIntl(<DevWhatsAppOutbox load={async () => [MESSAGE]} play={async () => false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Marquer remis" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("L’API a refusé cet évènement."));
    refused.unmount();

    const empty = renderWithIntl(<DevWhatsAppOutbox load={async () => []} />);
    expect(await screen.findByText("Aucun message simulé")).toBeInTheDocument();
    empty.unmount();

    const load = vi.fn(async () => null);
    renderWithIntl(<DevWhatsAppOutbox load={load} />);
    expect(await screen.findByText("Messages indisponibles")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });

  it("the page is 404 in production, the outbox in development", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => DevWhatsAppPage()).toThrow("NEXT_NOT_FOUND");
    vi.stubEnv("NODE_ENV", "development");
    expect(DevWhatsAppPage()).toBeTruthy();
  });

  it("talks to the API through the site's origin, and reads a refusal as such", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ messages: [MESSAGE] }), { status: 200 }));
    expect(await loadOutbox(fetcher)).toEqual([MESSAGE]);
    expect(fetcher).toHaveBeenCalledWith("/api/v1/dev/whatsapp", expect.objectContaining({ credentials: "same-origin" }));
    expect(await loadOutbox(vi.fn(async () => new Response("", { status: 404 })))).toBeNull();

    const post = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(await playEvent({ kind: "read", wamid: "wamid.dev-msg-1" }, post)).toBe(true);
    expect(post).toHaveBeenCalledWith("/api/v1/dev/whatsapp/events", expect.objectContaining({ method: "POST", body: JSON.stringify({ kind: "read", wamid: "wamid.dev-msg-1" }) }));
    expect(await playEvent({ kind: "read", wamid: "x" }, vi.fn(async () => new Response("", { status: 404 })))).toBe(false);
  });
});
