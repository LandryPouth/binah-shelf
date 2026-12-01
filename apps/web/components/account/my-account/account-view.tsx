"use client";

import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { EmptyState } from "@binah/ui/components/states";
import { TapRow } from "@binah/ui/components/tap-row";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { resendConfirmation } from "@/lib/account-emails-client";
import { signOutDevice, signOutOthers } from "@/lib/account-client";
import { initialsOf } from "@/lib/initials";
import { routes } from "@/lib/navigation";
import { signOut } from "@/lib/session-client";
import { DeleteOverlay, NameOverlay, PasswordOverlay } from "./account-forms";
import { type AccountDevice, type AccountOverlay, type AccountProfile, SOON_SECTIONS, type SoonSection } from "./types";

type Props = { profile: AccountProfile; devices: AccountDevice[] };

/** The desktop sections, in page order: the ids the table of contents points at. */
const SECTIONS = ["profile", "addresses", "payment", "notifications", "security"] as const;
type Section = (typeof SECTIONS)[number];

const ghostLink =
  "cursor-pointer bg-transparent p-0 text-sm font-medium text-ink underline underline-offset-3 hover:text-accent-strong focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50";

/**
 * `/account` (story 02-06), boards Compte (desktop) and Compte-mobile: who the reader is,
 * their profile, password and devices, sign-out and deletion. Addresses, Mobile Money and
 * notifications are « à venir » until their epics; no figure is shown until real orders
 * exist (no sentence of zeros).
 */
export function AccountView({ profile, devices }: Props) {
  const t = useTranslations("myAccount");
  const session = useTranslations("auth.session");
  const close = useTranslations("shell")("close");
  const router = useRouter();
  const [overlay, setOverlay] = useState<AccountOverlay | null>(null);
  const open = (name: AccountOverlay) => () => setOverlay(name);
  const openChange = (name: AccountOverlay) => (next: boolean) => setOverlay(next ? name : null);
  const providers = profile.providers.map((provider) => t(`providers.${provider}`)).join(", ");

  const done = (message: string) => () => {
    setOverlay(null);
    toast.success(message);
    router.refresh();
  };

  async function confirmSignOut() {
    if (await signOut()) {
      toast.info(session("signedOut"));
      router.replace(routes.home);
      router.refresh();
      return;
    }
    toast.error(session("signOutFailed"));
  }

  const signOutWay = profile.hasPassword
    ? providers
      ? t("signOut.wayBoth", { providers })
      : t("signOut.wayPassword")
    : t("signOut.wayProvider", { providers });

  return (
    <div data-slot="account" className="pb-6">
      <header className="flex flex-wrap items-center gap-3.5 pt-4 pb-4.5 desktop:gap-5.5 desktop:pt-2 desktop:pb-0">
        <span
          aria-hidden="true"
          className="inline-flex size-14.5 shrink-0 items-center justify-center rounded-full bg-sky text-lg font-semibold text-ink desktop:size-24 desktop:bg-illustration-rose desktop:text-[34px]"
        >
          {initialsOf(profile.name)}
        </span>
        <div className="min-w-0 flex-1 desktop:min-w-55">
          <h1 className="font-serif text-4xl leading-none font-normal break-words text-ink desktop:text-[clamp(40px,5vw,64px)]">
            {profile.name}
          </h1>
          <p className="mt-1 text-[13px] break-words text-muted desktop:mt-1.5 desktop:text-base">
            {profile.email} · {t("memberSince", { date: profile.memberSince })}
          </p>
        </div>
        <Button type="button" variant="outline" className="hidden h-11.5 px-5.5 desktop:inline-flex" onClick={open("name")}>
          {t("editProfile")}
        </Button>
      </header>

      <DesktopSections profile={profile} devices={devices} providers={providers} open={open} />
      <MobileSections profile={profile} providers={providers} open={open} />

      <NameOverlay
        name={profile.name}
        open={overlay === "name"}
        onOpenChange={openChange("name")}
        onDone={done(t("profile.saved"))}
      />
      <PasswordOverlay
        hasPassword={profile.hasPassword}
        open={overlay === "password"}
        onOpenChange={openChange("password")}
        onDone={done(t("password.done"))}
      />
      <DeleteOverlay
        open={overlay === "delete"}
        onOpenChange={openChange("delete")}
        onDone={() => {
          setOverlay(null);
          toast.info(t("delete.done"));
          router.replace(routes.home);
          router.refresh();
        }}
      />
      <AlertOverlay
        open={overlay === "signOut"}
        onOpenChange={openChange("signOut")}
        title={t("signOut.title")}
        description={t("signOut.description", { way: signOutWay })}
        cancelLabel={t("signOut.stay")}
        confirmLabel={t("signOut.confirm")}
        onConfirm={confirmSignOut}
      />
      <Overlay
        open={overlay === "security"}
        onOpenChange={openChange("security")}
        title={t("security.title")}
        closeLabel={close}
      >
        <PasswordRow profile={profile} providers={providers} onOpen={open("password")} tap />
        <DeviceList devices={devices} className="mt-2.5" />
        <TapRow
          value={t("delete.label")}
          hint={t("delete.hint")}
          onClick={open("delete")}
          className="text-danger"
        />
      </Overlay>
      {SOON_SECTIONS.map((section) => (
        <Overlay
          key={section}
          open={overlay === section}
          onOpenChange={openChange(section)}
          title={t(`soon.${section}.title`)}
          closeLabel={close}
        >
          <SoonState section={section} inOverlay />
        </Overlay>
      ))}
    </div>
  );
}

function DesktopSections({
  profile,
  devices,
  providers,
  open,
}: {
  profile: AccountProfile;
  devices: AccountDevice[];
  providers: string;
  open: (name: AccountOverlay) => () => void;
}) {
  const t = useTranslations("myAccount");
  const current = useCurrentSection();
  return (
    <div data-slot="account-desktop" className="hidden pt-7.5 desktop:grid desktop:grid-cols-[minmax(0,1fr)] desktop:gap-0 min-[901px]:grid-cols-[220px_minmax(0,1fr)] min-[901px]:gap-14">
      <nav aria-label={t("toc.label")} className="sticky top-24 hidden flex-col gap-0.5 self-start min-[901px]:flex">
        {SECTIONS.map((section) => (
          <a
            key={section}
            href={`#${section}`}
            aria-current={current === section ? "location" : undefined}
            className={cn(
              "border-l-2 border-transparent py-2.25 pl-3.5 text-[14.5px] text-muted no-underline hover:text-ink",
              current === section && "border-ink font-semibold text-ink",
            )}
          >
            {t(`toc.${section}`)}
          </a>
        ))}
        <Link href={routes.shelf} className="border-l-2 border-transparent py-2.25 pl-3.5 text-[14.5px] text-muted no-underline hover:text-ink">
          {t("toc.shelf")}
        </Link>
      </nav>
      <div>
        <Group id="profile" title={t("profile.title")}>
          <Row title={t("profile.name")} detail={profile.name}>
            <button type="button" className={ghostLink} onClick={open("name")}>
              {t("profile.edit")}
            </button>
          </Row>
          <EmailRow profile={profile} />
          {profile.providers.length ? (
            <Row title={t("profile.providers")} detail={providers}>
              <Status ok>{t("profile.linked")}</Status>
            </Row>
          ) : null}
        </Group>
        {SOON_SECTIONS.map((section) => (
          <div key={section} id={section} className="mb-14 scroll-mt-24">
            <SoonState section={section} />
          </div>
        ))}
        <Group id="security" title={t("security.title")}>
          <PasswordRow profile={profile} providers={providers} onOpen={open("password")} />
          <div className="border-b border-line py-4.5">
            <b className="font-semibold">{t("devices.title")}</b>
            <DeviceList devices={devices} className="mt-1" />
          </div>
          <Row title={t("delete.label")} detail={t("delete.hint")}>
            <button type="button" className={cn(ghostLink, "text-accent-strong")} onClick={open("delete")}>
              {t("delete.action")}
            </button>
          </Row>
          <Button type="button" variant="outline" className="mt-6.5 h-11.5 px-5.5" onClick={open("signOut")}>
            {t("signOut.button")}
          </Button>
        </Group>
      </div>
    </div>
  );
}

function MobileSections({
  profile,
  providers,
  open,
}: {
  profile: AccountProfile;
  providers: string;
  open: (name: AccountOverlay) => () => void;
}) {
  const t = useTranslations("myAccount");
  return (
    <div data-slot="account-mobile" className="desktop:hidden">
      <MobileGroup title={t("groups.profile")}>
        <TapRow label={t("profile.name")} value={profile.name} onClick={open("name")} />
        <EmailRow profile={profile} compact />
        {profile.providers.length ? (
          <Row title={t("profile.providers")} detail={providers} compact>
            <Status ok>{t("profile.linked")}</Status>
          </Row>
        ) : null}
      </MobileGroup>
      <MobileGroup title={t("groups.buy")}>
        <TapRow value={t("soon.addresses.tap")} hint={t("soon.addresses.hint")} onClick={open("addresses")} />
        <TapRow value={t("soon.payment.tap")} hint={t("soon.payment.hint")} onClick={open("payment")} />
      </MobileGroup>
      <MobileGroup title={t("groups.preferences")}>
        <TapRow value={t("soon.notifications.tap")} hint={t("soon.notifications.hint")} onClick={open("notifications")} />
      </MobileGroup>
      <MobileGroup title={t("groups.help")}>
        <TapRow value={t("security.help")} hint={t("security.helpHint")} href={routes.help} linkAs={Link} />
        <TapRow value={t("security.title")} hint={t("security.hint")} onClick={open("security")} />
      </MobileGroup>
      <button
        type="button"
        onClick={open("signOut")}
        className="mt-7 block h-13 w-full cursor-pointer rounded-button bg-surface text-[15px] font-medium text-danger ring-1 ring-line ring-inset focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {t("signOut.button")}
      </button>
    </div>
  );
}

function MobileGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="text-[11.5px] font-semibold tracking-[0.12em] text-muted uppercase">{title}</h2>
      {children}
    </section>
  );
}

function Group({ id, title, children }: { id: Section; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mb-14 scroll-mt-24 border-t-2 border-ink pt-4.5">
      <h2 id={`${id}-title`} className="font-serif text-[32px] leading-none font-normal text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A settings line (`.row` of the board): what, a grey detail, and its action on the right. */
function Row({ title, detail, children, compact }: { title: string; detail?: ReactNode; children?: ReactNode; compact?: boolean }) {
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-5 border-b border-line",
        compact ? "min-h-15 gap-3 py-3" : "py-4.5",
      )}
    >
      <span className="min-w-0">
        <b className={cn("block", compact ? "text-[12.5px] font-normal text-muted" : "font-semibold")}>{title}</b>
        {detail ? (
          <small className={cn("block break-words", compact ? "text-base font-medium text-ink" : "mt-0.75 text-[13px] text-muted")}>
            {detail}
          </small>
        ) : null}
      </span>
      {children}
    </div>
  );
}

function Status({ ok, children }: { ok?: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6.5 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap before:size-1.75 before:rounded-full before:bg-current",
        ok ? "bg-ok-soft text-ok" : "bg-mist text-ink-2",
      )}
    >
      {children}
    </span>
  );
}

/** The address, whether it is confirmed and, when not, « Renvoyer le lien » (story 02-04). */
function EmailRow({ profile, compact }: { profile: AccountProfile; compact?: boolean }) {
  const t = useTranslations("myAccount.profile");
  const emails = useTranslations("accountEmails");
  const [state, setState] = useState<"idle" | "pending" | "sent">("idle");

  async function resend() {
    setState("pending");
    const outcome = await resendConfirmation();
    if (outcome.ok) {
      setState("sent");
      toast.success(t("resent"));
      return;
    }
    setState("idle");
    toast.error(outcome.error === "rateLimited" ? emails("errors.rateLimited") : emails("notice.failed"));
  }

  return (
    <Row
      title={t("email")}
      compact={compact}
      detail={
        <>
          {profile.email}
          {!profile.emailVerified && state !== "sent" ? (
            <>
              {" · "}
              <button type="button" className={ghostLink} disabled={state === "pending"} onClick={resend}>
                {t("resend")}
              </button>
            </>
          ) : null}
        </>
      }
    >
      <Status ok={profile.emailVerified}>{profile.emailVerified ? t("verified") : t("unverified")}</Status>
    </Row>
  );
}

function PasswordRow({
  profile,
  providers,
  onOpen,
  tap,
}: {
  profile: AccountProfile;
  providers: string;
  onOpen: () => void;
  tap?: boolean;
}) {
  const t = useTranslations("myAccount.password");
  const title = profile.hasPassword ? t("changeTitle") : t("chooseTitle");
  const hint = profile.hasPassword ? t("changeHint") : t("none", { providers });
  if (tap) return <TapRow value={title} hint={hint} onClick={onOpen} />;
  return (
    <Row title={t("label")} detail={profile.hasPassword ? t("set") : t("none", { providers })}>
      <button type="button" className={ghostLink} onClick={onOpen}>
        {profile.hasPassword ? t("change") : t("choose")}
      </button>
    </Row>
  );
}

/** Each signed-in device: « cet appareil », or a button that signs it out at once. */
function DeviceList({ devices, className }: { devices: AccountDevice[]; className?: string }) {
  const t = useTranslations("myAccount");
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const others = devices.filter((device) => !device.current);

  async function run(key: string, action: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setPending(key);
    const outcome = await action();
    setPending(null);
    if (outcome.ok || outcome.error === "gone") toast.success(success);
    else toast.error(t("errors.failed"));
    router.refresh();
  }

  return (
    <div className={className}>
      <ul aria-label={t("devices.title")}>
        {devices.map((device) => {
          const name = device.device ?? t("devices.unknown");
          return (
            <li key={device.id} className="flex min-h-12 items-center gap-3 border-b border-line py-2.5 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block break-words">{name}</span>
                <span className="block text-[13px] text-muted">{device.lastUsed ?? t("devices.now")}</span>
              </span>
              {device.current ? (
                <Status ok>{t("devices.thisDevice")}</Status>
              ) : (
                <button
                  type="button"
                  className={cn(ghostLink, "min-h-11")}
                  aria-label={t("devices.signOutLabel", { device: name })}
                  disabled={pending !== null}
                  onClick={() => run(device.id, () => signOutDevice(device.id), t("devices.signedOut"))}
                >
                  {t("devices.signOut")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {others.length > 1 ? (
        <button
          type="button"
          className={cn(ghostLink, "mt-2 min-h-11")}
          disabled={pending !== null}
          onClick={() => run("others", signOutOthers, t("devices.othersSignedOut"))}
        >
          {t("devices.signOutOthers")}
        </button>
      ) : others.length === 0 ? (
        <p className="mt-1 text-[13px] text-muted">{t("devices.onlyThis")}</p>
      ) : null}
    </div>
  );
}

/** A section whose epic is still to come: the board's place, with the « à venir » state in it. */
function SoonState({ section, inOverlay }: { section: SoonSection; inOverlay?: boolean }) {
  const t = useTranslations("myAccount.soon");
  return (
    <EmptyState
      level={2}
      art="empty"
      label={t("label")}
      // check-messages-ignore: SoonSection is one of the keys of myAccount.soon (SOON_SECTIONS in types.ts)
      title={inOverlay ? t(`${section}.arrives`) : t(`${section}.title`)}
      description={
        inOverlay ? (
          // check-messages-ignore: same proof as above
          t(`${section}.description`)
        ) : (
          <>
            {/* check-messages-ignore: same proof as above */}
            {t(`${section}.arrives`)} {t(`${section}.description`)}
          </>
        )
      }
      className={cn(inOverlay ? "border-t-0 pt-0 pb-2" : "pt-4.5")}
    />
  );
}

/** The section of the table of contents in view, as the reader scrolls. */
function useCurrentSection(): Section {
  const [current, setCurrent] = useState<Section>("profile");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const first = visible[0]?.target.id;
        if (first && (SECTIONS as readonly string[]).includes(first)) setCurrent(first as Section);
      },
      { rootMargin: "-96px 0px -60% 0px" },
    );
    for (const section of SECTIONS) {
      const element = document.getElementById(section);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);
  return current;
}
