"use client";

import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { EmptyState, ErrorState, ShelfArt } from "@binah/ui/components/states";
import { TapRow } from "@binah/ui/components/tap-row";
import { cn } from "@binah/ui/lib/utils";
import { Link, useRouter } from "@/i18n/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/lib/locale";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { type AccountOutcome, signOutDevice, signOutOthers } from "@/lib/account-client";
import { resendConfirmation } from "@/lib/account-emails-client";
import { initialsOf } from "@/lib/initials";
import { localeMemory } from "@/lib/locale-client";
import { routes } from "@/lib/navigation";
import { signOut } from "@/lib/session-client";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { NotificationSettings, useNotificationsSummary } from "@/components/account/notifications/notification-settings";
import type { MyNotifications } from "@/lib/notifications-client";
import { ReceivedTags } from "@/components/reputation/received-tags";
import type { RatingTagCount } from "@/lib/ratings";
import { DeleteOverlay, NameOverlay, PasswordOverlay } from "./account-forms";
import { type AccountDevice, type AccountOverlay, type AccountProfile, SOON_SECTIONS, type SoonSection } from "./types";

/** `devices` is null when the list could not be read: the rest of the page still works. */
/**
 * `sellLabel`: « Ouvrir ma boutique sur Binah Shelf » (board Compte), the page's words (story 03-03); for a
 * seller whose shop is approved, « Aller à mon espace vendeur » with `sellHref` the seller space (story 16-04).
 */
/**
 * `notifications`: « Ce qu'on vous envoie » (story 11-03), null when it could not be read.
 * `received`: « Ce que disent les boutiques » (story 18-04), null under 3 shops, left out when unreadable.
 */
type Props = { profile: AccountProfile; devices: AccountDevice[] | null; sellLabel: string; sellHref?: string; notifications: MyNotifications | null; received?: RatingTagCount[] | null };

/** The desktop sections, in page order: the ids the table of contents points at. */
const SECTIONS = ["profile", "addresses", "payment", "notifications", "ratings", "security"] as const;
type Section = (typeof SECTIONS)[number];

/** The forms the « Données & sécurité » drawer opens, which hand back to it when put away. */
type SecurityChild = "password" | "delete";

const ghostLink =
  "inline-flex min-h-11 cursor-pointer items-center bg-transparent p-0 text-sm font-medium text-ink underline underline-offset-3 hover:text-accent-strong focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none aria-disabled:cursor-default aria-disabled:opacity-50";

/** Focuses the element marked `data-focus-key={key}` once the overlay that holds it has opened. */
function focusSoon(key: string) {
  requestAnimationFrame(() => {
    const element = document.querySelector<HTMLElement>(`[data-focus-key="${key}"]`);
    (element?.matches("button, a") ? element : element?.querySelector<HTMLElement>("button, a"))?.focus();
  });
}

/**
 * `/account` (story 02-06), boards Compte (desktop) and Compte-mobile: who the reader is,
 * their profile, password and devices, « Ce qu'on vous envoie » (story 11-03), sign-out and
 * deletion. Delivery addresses are saved by the order, only said here; Mobile Money is « à venir »
 * until its epic; no figure is shown until real orders exist (no sentence of zeros).
 */
export function AccountView({ profile, devices, sellLabel, sellHref = routes.sellOnboarding, notifications: initialNotifications, received }: Props) {
  const t = useTranslations("myAccount");
  const session = useTranslations("auth.session");
  const close = useTranslations("shell")("close");
  const format = useFormatter();
  const router = useRouter();
  const [overlay, setOverlay] = useState<AccountOverlay | null>(null);
  // Shared by the desktop section and the mobile drawer: a switch moved in one shows in the other.
  const [notifications, setNotifications] = useState(initialNotifications);
  const notificationsTitle = useTranslations("notificationPrefs")("title");
  const ratingsTitle = useTranslations("ratings.account")("title");
  // A form opened from the security drawer (mobile) goes back to it, on its row, when put away.
  const [returnTo, setReturnTo] = useState<SecurityChild | null>(null);
  // The security drawer reopened by such a form no longer knows the row that first opened it.
  const chained = useRef(false);
  const open = (name: AccountOverlay) => () => setOverlay(name);
  const openChange = (name: AccountOverlay) => (next: boolean) => {
    setOverlay(next ? name : null);
    if (!next && name === "security" && chained.current) {
      chained.current = false;
      focusSoon("security-open");
    }
  };
  const openFromSecurity = (name: SecurityChild) => () => {
    setReturnTo(name);
    setOverlay(name);
  };
  const childChange = (name: SecurityChild) => (next: boolean) => {
    if (next) return setOverlay(name);
    if (returnTo !== name) return setOverlay(null);
    setReturnTo(null);
    chained.current = true;
    setOverlay("security");
    focusSoon(`security-${name}`);
  };
  const names = profile.providers.map((provider) => t(`providers.${provider}`));
  /** « Google et Facebook » for the linked services, « Google ou Facebook » for a way back in. */
  const providers = format.list(names, { type: "conjunction" });
  const anyProvider = format.list(names, { type: "disjunction" });

  const finish = () => {
    chained.current = false;
    setReturnTo(null);
    setOverlay(null);
  };
  const done = (message: string) => () => {
    finish();
    toast.success(message);
    router.refresh();
  };

  async function confirmSignOut() {
    if (await signOut()) {
      // The next sign-in on this browser lines the language up with its account again (story 12-01).
      localeMemory.forget();
      toast.info(session("signedOut"));
      router.replace(routes.home);
      router.refresh();
      return;
    }
    toast.error(session("signOutFailed"));
  }

  const signOutWay = profile.hasPassword
    ? names.length
      ? t("signOut.wayBoth", { providers: anyProvider })
      : t("signOut.wayPassword")
    : t("signOut.wayProvider", { providers: anyProvider });

  return (
    <div data-slot="account" className="pb-6">
      <header className="flex flex-wrap items-center gap-3.5 pt-4 pb-4.5 desktop:gap-5.5 desktop:pt-2 desktop:pb-0">
        <span
          aria-hidden="true"
          className="inline-flex size-14.5 shrink-0 items-center justify-center rounded-full bg-sky text-lg font-semibold text-ink desktop:size-18 desktop:bg-illustration-rose desktop:text-[26px] wide:size-24 wide:text-[34px]"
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

      <DesktopSections
        profile={profile}
        devices={devices}
        providers={providers}
        anyProvider={anyProvider}
        open={open}
        sellLabel={sellLabel}
        sellHref={sellHref}
        received={received}
        notifications={<NotificationSettings value={notifications} onChange={setNotifications} emailVerified={profile.emailVerified} />}
      />
      <MobileSections profile={profile} providers={providers} open={open} sellLabel={sellLabel} sellHref={sellHref} notifications={notifications} received={received} />

      <NameOverlay
        name={profile.name}
        open={overlay === "name"}
        onOpenChange={openChange("name")}
        onDone={done(t("profile.saved"))}
      />
      <PasswordOverlay
        hasPassword={profile.hasPassword}
        providers={profile.providers}
        anyProvider={anyProvider}
        open={overlay === "password"}
        onOpenChange={childChange("password")}
        onDone={(staysSignedIn) => {
          if (staysSignedIn) return done(t("password.done"))();
          // No session kept on this device (its refresh cookie missing): signed out, say so.
          finish();
          toast.info(t("password.doneSignedOut"));
          router.refresh();
        }}
      />
      <DeleteOverlay
        hasPassword={profile.hasPassword}
        providers={profile.providers}
        open={overlay === "delete"}
        onOpenChange={childChange("delete")}
        onDone={() => {
          finish();
          localeMemory.forget();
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
        <div data-focus-key="security-password">
          <PasswordRow profile={profile} anyProvider={anyProvider} onOpen={openFromSecurity("password")} tap />
        </div>
        <DeviceList devices={devices} className="mt-2.5" />
        <div data-focus-key="security-delete">
          <TapRow value={t("delete.label")} hint={t("delete.hint")} onClick={openFromSecurity("delete")} className="text-danger" />
        </div>
      </Overlay>
      <Overlay open={overlay === "notifications"} onOpenChange={openChange("notifications")} title={notificationsTitle} closeLabel={close}>
        <NotificationSettings value={notifications} onChange={setNotifications} emailVerified={profile.emailVerified} compact />
      </Overlay>
      {received === undefined ? null : (
        <Overlay open={overlay === "ratings"} onOpenChange={openChange("ratings")} title={ratingsTitle} closeLabel={close}>
          <ReceivedTags tags={received} />
        </Overlay>
      )}
      <Overlay open={overlay === "addresses"} onOpenChange={openChange("addresses")} title={t("addresses.title")} closeLabel={close}>
        <p className="pb-2 text-ink-2">{t("addresses.description")}</p>
      </Overlay>
      {SOON_SECTIONS.map((section) => (
        <Overlay
          key={section}
          open={overlay === section}
          onOpenChange={openChange(section)}
          title={t(`soon.${section}.title`)}
          closeLabel={close}
        >
          <SoonState section={section} />
        </Overlay>
      ))}
    </div>
  );
}

function DesktopSections({
  profile,
  devices,
  providers,
  anyProvider,
  open,
  sellLabel,
  sellHref,
  notifications,
  received,
}: {
  received?: RatingTagCount[] | null;
  profile: AccountProfile;
  devices: AccountDevice[] | null;
  providers: string;
  anyProvider: string;
  open: (name: AccountOverlay) => () => void;
  sellLabel: string;
  sellHref: string;
  notifications: ReactNode;
}) {
  const t = useTranslations("myAccount");
  const tNotifications = useTranslations("notificationPrefs");
  const tRatings = useTranslations("ratings.account");
  const current = useCurrentSection();
  return (
    <div data-slot="account-desktop" className="hidden pt-7.5 desktop:grid desktop:grid-cols-[minmax(0,1fr)] desktop:gap-0 wide:grid-cols-[220px_minmax(0,1fr)] wide:gap-14">
      <nav aria-label={t("toc.label")} className="sticky top-24 hidden flex-col gap-0.5 self-start wide:flex">
        {SECTIONS.filter((section) => section !== "ratings" || received !== undefined).map((section) => (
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
        <Link href={routes.orders} className="border-l-2 border-transparent py-2.25 pl-3.5 text-[14.5px] text-muted no-underline hover:text-ink">
          {t("toc.orders")}
        </Link>
        <Link href={routes.shelf} className="border-l-2 border-transparent py-2.25 pl-3.5 text-[14.5px] text-muted no-underline hover:text-ink">
          {t("toc.shelf")}
        </Link>
        <Link href={routes.reliability} className="border-l-2 border-transparent py-2.25 pl-3.5 text-[14.5px] text-muted no-underline hover:text-ink">
          {t("toc.reliability")}
        </Link>
      </nav>
      <div>
        <Group id="profile" title={t("profile.title")}>
          <Row title={t("profile.name")} detail={profile.name} action={(describedBy) => (
            <Button variant="bare" type="button" className={ghostLink} aria-describedby={describedBy} onClick={open("name")}>
              {t("profile.edit")}
            </Button>
          )} />
          <EmailRow profile={profile} />
          {profile.providers.length ? (
            <Row title={t("profile.providers")} detail={providers} action={() => <Status ok>{t("profile.linked")}</Status>} />
          ) : null}
          <LanguageRow />
          <Row title={t("reliability.title")} detail={t("reliability.hint")} action={(describedBy) => (
            <Link href={routes.reliability} className={ghostLink} aria-describedby={describedBy}>
              {t("reliability.see")}
            </Link>
          )} />
        </Group>
        <Group id="addresses" title={t("addresses.title")}>
          <p className="max-w-[440px] pt-5 text-ink-2">{t("addresses.description")}</p>
        </Group>
        {SOON_SECTIONS.map((section) => (
          <Group key={section} id={section} title={t(`soon.${section}.title`)}>
            <SoonBody section={section} />
          </Group>
        ))}
        <Group id="notifications" title={tNotifications("title")}>
          {notifications}
        </Group>
        {received === undefined ? null : (
          <Group id="ratings" title={tRatings("title")}>
            <ReceivedTags tags={received} />
          </Group>
        )}
        <Group id="security" title={t("security.title")}>
          <PasswordRow profile={profile} anyProvider={anyProvider} onOpen={open("password")} />
          <div className="border-b border-line py-4.5">
            <b className="font-semibold">{t("devices.title")}</b>
            <DeviceList devices={devices} className="mt-1" />
          </div>
          <Row title={t("delete.label")} detail={t("delete.hint")} action={(describedBy) => (
            <Button variant="bare" type="button" className={cn(ghostLink, "text-accent-strong")} aria-describedby={describedBy} onClick={open("delete")}>
              {t("delete.action")}
            </Button>
          )} />
          <div className="mt-6.5 flex flex-wrap gap-3">
            <Button type="button" variant="outline" className="h-11.5 px-5.5" onClick={open("signOut")}>
              {t("signOut.button")}
            </Button>
            <SellLink label={sellLabel} href={sellHref} />
          </div>
        </Group>
      </div>
    </div>
  );
}

function MobileSections({
  profile,
  providers,
  open,
  sellLabel,
  sellHref,
  notifications,
  received,
}: {
  received?: RatingTagCount[] | null;
  profile: AccountProfile;
  providers: string;
  open: (name: AccountOverlay) => () => void;
  sellLabel: string;
  sellHref: string;
  notifications: MyNotifications | null;
}) {
  const t = useTranslations("myAccount");
  const tNotifications = useTranslations("notificationPrefs");
  const summary = useNotificationsSummary(notifications);
  const tRatings = useTranslations("ratings.account");
  return (
    <div data-slot="account-mobile" className="desktop:hidden">
      <MobileGroup title={t("groups.profile")}>
        <TapRow label={t("profile.name")} value={profile.name} onClick={open("name")} />
        <EmailRow profile={profile} compact />
        {profile.providers.length ? (
          <Row title={t("profile.providers")} detail={providers} compact action={() => <Status ok>{t("profile.linked")}</Status>} />
        ) : null}
      </MobileGroup>
      <MobileGroup title={t("groups.buy")}>
        <TapRow value={t("orders.tap")} hint={t("orders.hint")} href={routes.orders} linkAs={Link} />
        <TapRow value={t("addresses.tap")} hint={t("addresses.hint")} onClick={open("addresses")} />
        <TapRow value={t("soon.payment.tap")} hint={t("soon.payment.hint")} onClick={open("payment")} />
        <TapRow value={t("reliability.title")} hint={t("reliability.hint")} href={routes.reliability} linkAs={Link} />
      </MobileGroup>
      <MobileGroup title={t("groups.preferences")}>
        <LanguageRow compact />
        <TapRow value={tNotifications("title")} hint={summary} onClick={open("notifications")} />
        {received === undefined ? null : <TapRow value={tRatings("title")} onClick={open("ratings")} />}
      </MobileGroup>
      <MobileGroup title={t("groups.help")}>
        <TapRow value={t("security.help")} hint={t("security.helpHint")} href={routes.help} linkAs={Link} />
        <div data-focus-key="security-open">
          <TapRow value={t("security.title")} hint={t("security.hint")} onClick={open("security")} />
        </div>
      </MobileGroup>
      <Button
        variant="bare"
        type="button"
        onClick={open("signOut")}
        className="mt-7 block h-13 w-full cursor-pointer rounded-button bg-surface text-[15px] font-medium text-danger ring-1 ring-line ring-inset focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {t("signOut.button")}
      </Button>
      <SellLink label={sellLabel} href={sellHref} className="mt-3 h-13 w-full" />
    </div>
  );
}

/** « Ouvrir ma boutique sur Binah Shelf » (board Compte): the steps of story 03-03; a seller's own space once approved. */
function SellLink({ label, href, className }: { label: string; href: string; className?: string }) {
  return (
    <Button asChild variant="ink" className={cn("h-11.5 px-5.5", className)}>
      <Link href={href}>{label}</Link>
    </Button>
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

/** « Langue » (story 12-01): the switcher as the row's action; the choice is saved on the account. */
function LanguageRow({ compact }: { compact?: boolean }) {
  const t = useTranslations("language");
  return <Row title={t("label")} compact={compact} action={() => <LanguageSwitcher signedIn />} />;
}

/**
 * A settings line (`.row` of the board): what, a grey detail, and its action on the right.
 * The action gets the id of the title, so « Modifier » reads « Modifier, Nom ».
 */
function Row({
  title,
  detail,
  action,
  compact,
}: {
  title: string;
  detail?: ReactNode;
  action?: (describedBy: string) => ReactNode;
  compact?: boolean;
}) {
  const titleId = useId();
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-5 border-b border-line",
        compact ? "min-h-15 gap-3 py-3" : "py-4.5",
      )}
    >
      <span className="min-w-0">
        <b id={titleId} className={cn("block", compact ? "text-[12.5px] font-normal text-muted" : "font-semibold")}>
          {title}
        </b>
        {detail ? (
          <small className={cn("block break-words", compact ? "text-base font-medium text-ink" : "mt-0.75 text-[13px] text-muted")}>
            {detail}
          </small>
        ) : null}
      </span>
      {action?.(titleId)}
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
  const locale = useLocale() as Locale;
  const address = useRef<HTMLSpanElement>(null);

  async function resend() {
    if (state !== "idle") return;
    setState("pending");
    const outcome = await resendConfirmation(fetch, locale);
    if (outcome.ok) {
      setState("sent");
      toast.success(t("resent"));
      // The button goes away: focus stays on the address it was about.
      address.current?.focus();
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
          <span ref={address} tabIndex={-1} className="outline-none">
            {profile.email}
          </span>
          {!profile.emailVerified && state !== "sent" ? (
            <>
              {" · "}
              <Button variant="bare" type="button" className={ghostLink} aria-disabled={state === "pending" || undefined} onClick={resend}>
                {t("resend")}
              </Button>
            </>
          ) : null}
        </>
      }
      action={() => <Status ok={profile.emailVerified}>{profile.emailVerified ? t("verified") : t("unverified")}</Status>}
    />
  );
}

function PasswordRow({
  profile,
  anyProvider,
  onOpen,
  tap,
}: {
  profile: AccountProfile;
  anyProvider: string;
  onOpen: () => void;
  tap?: boolean;
}) {
  const t = useTranslations("myAccount.password");
  if (tap)
    return profile.hasPassword ? (
      <TapRow value={t("changeTitle")} hint={t("changeHint")} onClick={onOpen} />
    ) : (
      <TapRow value={t("chooseTitle")} hint={t("noneHint")} onClick={onOpen} />
    );
  return (
    <Row
      title={t("label")}
      detail={profile.hasPassword ? t("set") : t("none", { providers: anyProvider })}
      action={(describedBy) => (
        <Button variant="bare" type="button" className={ghostLink} aria-describedby={describedBy} onClick={onOpen}>
          {profile.hasPassword ? t("change") : t("choose")}
        </Button>
      )}
    />
  );
}

/**
 * Each signed-in device: « cet appareil », or a button that signs it out at once. Null:
 * the list could not be read, « Réessayer ». No row marked current (a page read just as
 * its token renewed): no « Déconnecter » at all, it could be this very device.
 */
function DeviceList({ devices, className }: { devices: AccountDevice[] | null; className?: string }) {
  const t = useTranslations("myAccount");
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);

  if (devices === null)
    return (
      <ErrorState
        level={2}
        title={t("devices.error")}
        retry={{ label: t("devices.retry"), onClick: () => router.refresh() }}
        className={cn("border-t-0 pt-2 pb-2", className)}
      />
    );

  const others = devices.filter((device) => !device.current);
  const knowsThisOne = devices.some((device) => device.current);

  async function run(key: string, action: () => Promise<AccountOutcome>, success: string) {
    if (pending) return;
    setPending(key);
    const outcome = await action();
    setPending(null);
    if (outcome.ok || (!outcome.ok && outcome.error === "gone")) {
      toast.success(success);
      // The row goes away: focus stays on the list.
      list.current?.focus();
    } else if (outcome.error === "signedOut") toast.error(t("errors.signedOut"));
    else toast.error(t("errors.failed"));
    router.refresh();
  }

  return (
    <div className={className}>
      <ul ref={list} tabIndex={-1} aria-label={t("devices.title")} className="outline-none">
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
              ) : knowsThisOne ? (
                <Button
                  variant="bare"
                  type="button"
                  className={ghostLink}
                  aria-label={t("devices.signOutLabel", { device: name })}
                  aria-disabled={pending !== null || undefined}
                  onClick={() => run(device.id, () => signOutDevice(device.id), t("devices.signedOut"))}
                >
                  {t("devices.signOut")}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {!knowsThisOne ? (
        <p className="mt-1 text-[13px] text-muted">{t("devices.noCurrent")}</p>
      ) : others.length > 1 ? (
        <Button
          variant="bare"
          type="button"
          className={cn(ghostLink, "mt-2")}
          aria-disabled={pending !== null || undefined}
          onClick={() => run("others", signOutOthers, t("devices.othersSignedOut"))}
        >
          {t("devices.signOutOthers")}
        </Button>
      ) : others.length === 0 ? (
        <p className="mt-1 text-[13px] text-muted">{t("devices.onlyThis")}</p>
      ) : null}
    </div>
  );
}

/** A section whose epic is still to come, in its drawer (mobile): the « à venir » state. */
function SoonState({ section }: { section: SoonSection }) {
  const t = useTranslations("myAccount.soon");
  return (
    <EmptyState
      level={2}
      art="empty"
      label={t("label")}
      // check-messages-ignore: SoonSection is one of the keys of myAccount.soon (SOON_SECTIONS in types.ts)
      title={t(`${section}.arrives`)}
      // check-messages-ignore: same proof as above
      description={t(`${section}.description`)}
      className="border-t-0 pt-0 pb-2"
    />
  );
}

/** The same state under its section heading (desktop): the board's place, filled. */
function SoonBody({ section }: { section: SoonSection }) {
  const t = useTranslations("myAccount.soon");
  return (
    <div className="pt-5">
      <span className="font-mono text-xs font-medium tracking-[0.04em] text-muted uppercase">{t("label")}</span>
      <ShelfArt empty />
      <p className="mt-4 max-w-[440px] text-ink-2">
        {/* check-messages-ignore: SoonSection is one of the keys of myAccount.soon (SOON_SECTIONS in types.ts) */}
        {t(`${section}.arrives`)} {t(`${section}.description`)}
      </p>
    </div>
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
