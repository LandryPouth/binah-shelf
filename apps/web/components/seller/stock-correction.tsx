"use client";

import type { MyListing, StockReason } from "@binah/openapi-client";
import { STOCK_ALERT_RULES, STOCK_RULES } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Textarea } from "@binah/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { fieldClass } from "@/components/auth/fields";
import { reasonsFor, saveCorrection, saveThreshold, type StagedStock, type StockErrors, stepTarget } from "@/lib/seller-stock";

/**
 * « Corriger un stock » (story 05-01; boards Vendeur-stock and Vendeur-stock-mobile, decided by the
 * human on 05/12/2026): the « Stock » cell of each row of « Mes livres » is the stepper `.qty`
 * (« − n + »). A tap stages a target (several taps add up), then « Corriger un stock » asks why:
 * the board's sticky side panel on a wide screen, the one overlay elsewhere (a Drawer on a phone).
 * « Enregistrer le mouvement » sends one movement holding the whole change, with the quantity the
 * seller saw: the API moves the stock only if it still holds it (409 `STOCK_CHANGED` otherwise).
 */

/** The board's `lay2` puts the panel beside the table from `wide:` (901 px); below, it opens over the page. */
const WIDE_QUERY = "(min-width: 901px)";

function subscribeWide(onChange: () => void) {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** `true` when the side column shows (server and first render: no, the page is mobile first). */
export function useIsWide(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}

/**
 * A quantity just saved, shown until the page reads the copy again: `base` is the quantity the page
 * held when the seller staged the change; once the page holds another one (read again after the
 * save, or changed elsewhere), the page's quantity is the truth and the entry is dropped.
 */
type Saved = { base: number; quantity: number };

type Correction = {
  staged: StagedStock | null;
  /** The quantity to show for a copy: what was just saved, until the page reads it again. */
  shown: (listing: Pick<MyListing, "id" | "quantity">) => number;
  /** Drops what was saved for `listing` once the page holds a quantity other than its base (review P3-2). */
  settle: (listing: Pick<MyListing, "id" | "quantity">) => void;
  stage: (listing: Pick<MyListing, "id" | "quantity" | "book" | "lowStockThreshold">, step: -1 | 1) => void;
  /** The staged copy's « Alerte stock bas à » (story 05-04): the page's when staged, then what was saved. */
  threshold: number | null;
  setThreshold: (threshold: number) => void;
  /** One more tap on the staged copy, from the panel or the overlay (its own − / +). */
  adjust: (step: -1 | 1) => void;
  cancel: () => void;
  reason: StockReason | null;
  setReason: (reason: StockReason | null) => void;
  note: string;
  setNote: (note: string) => void;
  errors: StockErrors;
  busy: boolean;
  save: () => Promise<void>;
  /** Counts the movements this page saw land (saved here, or found moved meanwhile): « Derniers mouvements » reads again on each (story 05-03). */
  revision: number;
};

const CorrectionContext = createContext<Correction | null>(null);

/** The state of « Corriger un stock » for the rows of « Mes livres » and their panel. */
export function StockCorrectionProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("stock");
  const tHolds = useTranslations("stockHolds");
  const router = useRouter();
  const [staged, setStaged] = useState<StagedStock | null>(null);
  const [saved, setSaved] = useState<Record<string, Saved>>({});
  /** The page's quantity of the staged copy when it was staged: the base of what is saved. */
  const [base, setBase] = useState<number | null>(null);
  const [reason, setReasonState] = useState<StockReason | null>(null);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<StockErrors>({});
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [threshold, setThreshold] = useState<number | null>(null);

  const value = useMemo<Correction>(() => {
    const shown = (listing: Pick<MyListing, "id" | "quantity">) => {
      const entry = saved[listing.id];
      return entry && entry.base === listing.quantity ? entry.quantity : listing.quantity;
    };
    const forget = (listingId: string) =>
      setSaved((current) => {
        if (!(listingId in current)) return current;
        const { [listingId]: _dropped, ...rest } = current;
        return rest;
      });
    const cancel = () => {
      setStaged(null);
      setBase(null);
      setThreshold(null);
      setReasonState(null);
      setNote("");
      setErrors({});
    };
    const restage = (next: StagedStock, same: boolean) => {
      setStaged(next);
      // A reason of the other sign no longer fits: the seller picks again.
      if (!same) {
        setReasonState(null);
        setNote("");
      } else if (reason && !reasonsFor(next).includes(reason)) setReasonState(null);
      setErrors({});
    };
    return {
      staged,
      shown,
      settle: (listing) => {
        const entry = saved[listing.id];
        if (entry && entry.base !== listing.quantity) forget(listing.id);
      },
      cancel,
      stage: (listing, step) => {
        if (busy) return;
        const same = staged?.listingId === listing.id;
        const from = same ? staged.from : shown(listing);
        if (!same) {
          setBase(listing.quantity);
          setThreshold(listing.lowStockThreshold);
        }
        restage({ listingId: listing.id, title: listing.book.title, from, to: stepTarget(same ? staged.to : from, step) }, same);
      },
      adjust: (step) => {
        if (busy || !staged) return;
        restage({ ...staged, to: stepTarget(staged.to, step) }, true);
      },
      threshold,
      setThreshold,
      reason,
      setReason: (next) => {
        setReasonState(next);
        setErrors((current) => ({ ...current, reason: undefined }));
      },
      note,
      setNote,
      errors,
      busy,
      revision,
      save: async () => {
        if (!staged || busy) return;
        setBusy(true);
        try {
          const outcome = await saveCorrection(staged, reason, note);
          if (outcome.ok) {
            const quantity = outcome.correction.quantity;
            setSaved((current) => ({ ...current, [staged.listingId]: { base: base ?? staged.from, quantity } }));
            toast.success(t("saved", { title: staged.title, count: outcome.correction.quantity }));
            setRevision((current) => current + 1);
            cancel();
            router.refresh();
            return;
          }
          if (outcome.errors) {
            setErrors(outcome.errors);
            return;
          }
          if (outcome.signedOut) {
            router.refresh();
            return;
          }
          if (outcome.reserved !== undefined) toast.error(tHolds("errors.reserved", { count: outcome.reserved }));
          else toast.error(t(`errors.${outcome.form ?? "failed"}`));
          // The stock moved meanwhile, a checkout holds the copies, or the copy is gone: the row is
          // read again (its « Réservé » too), the staged change dropped.
          if (outcome.reserved !== undefined || outcome.form === "changed" || outcome.form === "gone") {
            setRevision((current) => current + 1);
            forget(staged.listingId);
            cancel();
            router.refresh();
          }
        } finally {
          setBusy(false);
        }
      },
    };
  }, [staged, base, saved, threshold, reason, note, errors, busy, revision, router, t, tHolds]);

  return <CorrectionContext.Provider value={value}>{children}</CorrectionContext.Provider>;
}

/**
 * The movements this page saw land, or null outside a `StockCorrectionProvider` (« Mes livres »
 * without its stock tools): « Derniers mouvements » (story 05-03) reads again when it changes.
 */
export function useStockRevision(): number | null {
  return useContext(CorrectionContext)?.revision ?? null;
}

/** The pill's two buttons (shadcn `Button`): 44 px targets (ui-rules), the board's `.qty` look. */
const stepButton = "size-11 rounded-full text-lg font-medium text-ink hover:bg-mist disabled:text-line-strong";

/** « − » and « + » of the board's `.qty` pill around `children`. */
function StepPill({
  removeLabel,
  addLabel,
  canRemove,
  canAdd,
  onStep,
  children,
  className,
}: {
  removeLabel: string;
  addLabel: string;
  canRemove: boolean;
  canAdd: boolean;
  onStep: (step: -1 | 1) => void;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex h-11 items-center rounded-full shadow-line-strong", className)}>
      <Button type="button" variant="ghost" aria-label={removeLabel} disabled={!canRemove} onClick={() => onStep(-1)} className={stepButton}>
        <span aria-hidden="true">−</span>
      </Button>
      {children}
      <Button type="button" variant="ghost" aria-label={addLabel} disabled={!canAdd} onClick={() => onStep(1)} className={stepButton}>
        <span aria-hidden="true">+</span>
      </Button>
    </span>
  );
}

/**
 * The « Stock » cell: « − n + » (`.qty`). The staged target shows in the accent colour until it is
 * saved or dropped. Outside a `StockCorrectionProvider` the quantity alone is shown.
 */
export function StockStepper({ listing }: { listing: MyListing }) {
  const t = useTranslations("stock");
  const tBooks = useTranslations("myBooks");
  const correction = useContext(CorrectionContext);
  const settle = correction?.settle;
  // The page read the copy again: what was saved gives way to it (review P3-2).
  useEffect(() => settle?.(listing), [settle, listing]);
  const quantity = correction ? correction.shown(listing) : listing.quantity;
  const staged = correction?.staged?.listingId === listing.id ? correction.staged : null;
  const value = staged ? staged.to : quantity;
  const title = listing.book.title;
  const named = <span className="sr-only">{tBooks("stockNamed", { count: quantity })}</span>;
  if (!correction)
    return (
      <span data-slot="stock-cell" className="justify-self-end font-mono text-[15px] text-ink tabular-nums desktop:justify-self-start">
        <span aria-hidden="true">{quantity}</span>
        {named}
      </span>
    );
  return (
    <span data-slot="stock-cell" className="justify-self-end desktop:justify-self-start">
      <StepPill
        removeLabel={t("removeNamed", { title })}
        addLabel={t("addNamed", { title })}
        canRemove={value > STOCK_RULES.quantityMin && !correction.busy}
        canAdd={value < STOCK_RULES.quantityMax && !correction.busy}
        onStep={(step) => correction.stage(listing, step)}
      >
        <span
          data-slot="stock-value"
          data-staged={staged ? "" : undefined}
          aria-hidden="true"
          className={cn("min-w-[26px] text-center font-mono text-sm font-medium tabular-nums", staged ? "text-accent-strong" : "text-ink")}
        >
          {value}
        </span>
        {named}
      </StepPill>
    </span>
  );
}

const labelClass = "mb-2 block text-[13px] text-ink-2";
/** A reason: the chips of the app (`ToggleGroupItem`, as merge-picker.tsx), the chosen one in ink. */
const reasonChip =
  "h-11 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";

/**
 * « « Petit Pays » : 1 → 0 » in a live region that stays mounted (review P3-3: a region mounted
 * with its first words is not read out), before any tap `idle`; beside it the same − / + as the row
 * (the row is under the overlay, or left behind once the focus moved to the side panel).
 */
function ChangeLine({ correction, staged, idle }: { correction: Correction; staged: StagedStock | null; idle?: string }) {
  const t = useTranslations("stock");
  return (
    <div className="flex items-center justify-between gap-3">
      <p data-slot="stock-change" aria-live="polite" className={cn("text-[14px]", staged ? "text-ink-2" : "text-muted")}>
        {staged
          ? t.rich("change", { title: staged.title, from: staged.from, to: staged.to, b: (chunks) => <b className="font-semibold text-ink">{chunks}</b> })
          : idle}
      </p>
      {staged ? (
        <StepPill
          className="shrink-0"
          removeLabel={t("remove")}
          addLabel={t("add")}
          canRemove={staged.to > STOCK_RULES.quantityMin && !correction.busy}
          canAdd={staged.to < STOCK_RULES.quantityMax && !correction.busy}
          onStep={correction.adjust}
        />
      ) : null}
    </div>
  );
}

/** « Pourquoi ? (obligatoire) » with the reasons of the change's sign, and « Note ». */
function CorrectionFields({ correction, staged }: { correction: Correction; staged: StagedStock }) {
  const t = useTranslations("stock");
  const id = useId();
  const reasons = reasonsFor(staged);
  return (
    <div data-slot="stock-correction-fields">
      <Label id={`${id}-why`} className={cn(labelClass, "mt-3.5")}>
        {t("why")}
      </Label>
      {reasons.length ? (
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={2}
          value={correction.reason ?? ""}
          onValueChange={(value) => correction.setReason((value || null) as StockReason | null)}
          aria-labelledby={`${id}-why`}
          aria-required="true"
          aria-invalid={correction.errors.reason || undefined}
          aria-describedby={correction.errors.reason ? `${id}-why-error` : undefined}
          className="w-full flex-wrap"
        >
          {reasons.map((reason) => (
            <ToggleGroupItem key={reason} value={reason} className={reasonChip}>
              {t(`reasons.${reason}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      ) : (
        <p className="text-[13px] text-muted">{t("noChange")}</p>
      )}
      {correction.errors.reason ? (
        <p id={`${id}-why-error`} className="mt-1.5 text-[12.5px] text-danger">
          {t("errors.reason")}
        </p>
      ) : null}
      <Label htmlFor={`${id}-note`} className={cn(labelClass, "mt-3")}>
        {t("note")}
      </Label>
      <Textarea
        id={`${id}-note`}
        rows={2}
        value={correction.note}
        maxLength={STOCK_RULES.noteMax * 2}
        onChange={(event) => correction.setNote(event.target.value)}
        aria-invalid={correction.errors.note || undefined}
        aria-describedby={correction.errors.note ? `${id}-note-error` : undefined}
        className={cn(fieldClass, "h-auto min-h-12 w-full resize-none py-3")}
      />
      {correction.errors.note ? (
        <p id={`${id}-note-error`} className="mt-1.5 text-[12.5px] text-danger">
          {t("errors.note")}
        </p>
      ) : null}
    </div>
  );
}

/**
 * « Alerte stock bas à » (story 05-04; no board: a field under the reason, the board's `.field`):
 * 0–99, « 0 : jamais d'alerte ». Saved on its own (`PUT …/stock-threshold`): a setting, not a
 * movement; the page then reads the copy again, so its note and the chips follow at once.
 */
function ThresholdField({ correction, staged }: { correction: Correction; staged: StagedStock }) {
  const t = useTranslations("stockAlerts");
  const router = useRouter();
  const id = useId();
  const current = correction.threshold ?? STOCK_ALERT_RULES.thresholdDefault;
  const [text, setText] = useState(String(current));
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Blocked while the movement itself is being saved: that save may close the panel. */
  const locked = busy || correction.busy;
  const save = async () => {
    if (locked) return;
    setBusy(true);
    try {
      const outcome = await saveThreshold(staged.listingId, text);
      if (outcome.ok) {
        setInvalid(false);
        correction.setThreshold(outcome.result.lowStockThreshold);
        setText(String(outcome.result.lowStockThreshold));
        // A stock change still staged is not saved by this: said in the same toast (review P3-1).
        const pending = staged.to !== staged.from ? ` ${t("stockStillStaged")}` : "";
        toast.success(`${t("thresholdSaved", { title: staged.title, count: outcome.result.lowStockThreshold })}${pending}`);
        router.refresh();
        return;
      }
      if (outcome.form === "invalid") {
        setInvalid(true);
        return;
      }
      if (outcome.signedOut) {
        router.refresh();
        return;
      }
      toast.error(t(`errors.${outcome.form}`));
      if (outcome.form === "gone") router.refresh();
    } finally {
      setBusy(false);
    }
  };
  const unchanged = text.trim() === String(current);
  return (
    <div data-slot="stock-threshold" className="mt-4 border-t border-line pt-4">
      <Label htmlFor={`${id}-threshold`} className={labelClass}>
        {t("threshold")}
      </Label>
      <div className="flex items-center gap-2">
        <Input
          id={`${id}-threshold`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={2}
          disabled={correction.busy}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setInvalid(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void save();
            }
          }}
          aria-invalid={invalid || undefined}
          aria-describedby={`${id}-threshold-help`}
          className={cn(fieldClass, "w-20 text-center font-mono tabular-nums")}
        />
        <Button
          type="button"
          variant="outline"
          disabled={locked || unchanged}
          aria-busy={busy || undefined}
          onClick={() => void save()}
          className="h-12 flex-1 rounded-full px-4 text-[14px]"
        >
          {busy ? t("thresholdSaving") : t("thresholdSave")}
        </Button>
      </div>
      {/* Polite live region: the refusal is read out when it replaces the help (review P3-2). */}
      <p id={`${id}-threshold-help`} aria-live="polite" className={cn("mt-1.5 text-[12.5px]", invalid ? "text-danger" : "text-muted")}>
        {invalid ? t("errors.invalid") : t("thresholdHelp")}
      </p>
    </div>
  );
}

/** « Enregistrer le mouvement »: only with a reason and a change. */
function SaveButton({ correction, staged }: { correction: Correction; staged: StagedStock }) {
  const t = useTranslations("stock");
  const ready = staged.to !== staged.from && correction.reason !== null;
  return (
    <Button
      type="button"
      variant="ink"
      disabled={!ready || correction.busy}
      aria-busy={correction.busy || undefined}
      onClick={() => void correction.save()}
      className="h-12 w-full rounded-full px-6 text-[15px]"
    >
      {correction.busy ? t("saving") : t("save")}
    </Button>
  );
}

/**
 * The board's right column (`.aside.side`, wide screens): the panel « Corriger un stock », sticky
 * under the bar. Before any tap it says how to start. The first tap on a row moves the focus to the
 * panel's title (review P3-3), so a keyboard or screen reader goes on with the reasons; further
 * taps are the panel's own − / +. « Derniers mouvements » (story 05-03) comes in as `children`, under it.
 */
export function StockCorrectionAside({ children }: { children?: ReactNode }) {
  const t = useTranslations("stock");
  const correction = useContext(CorrectionContext);
  const wide = useIsWide();
  const staged = correction && wide ? correction.staged : null;
  const title = useRef<HTMLHeadingElement>(null);
  const stagedId = staged?.listingId ?? null;
  useEffect(() => {
    if (stagedId) title.current?.focus();
  }, [stagedId]);
  if (!correction) return null;
  return (
    <section aria-labelledby="stock-panel-title" data-slot="stock-correction-panel" className="sticky top-24 rounded-drawer bg-surface p-[26px] shadow-line">
      <h2 ref={title} id="stock-panel-title" tabIndex={-1} className="mb-3.5 text-[12px] font-semibold tracking-[0.1em] text-muted uppercase outline-none">
        {t("panelTitle")}
      </h2>
      <ChangeLine correction={correction} staged={staged} idle={t("pick")} />
      {staged ? (
        <>
          <CorrectionFields correction={correction} staged={staged} />
          <div className="mt-4">
            <SaveButton correction={correction} staged={staged} />
          </div>
          <ThresholdField key={staged.listingId} correction={correction} staged={staged} />
          <Button type="button" variant="ghost" onClick={correction.cancel} className="mt-2 h-11 w-full rounded-full text-[14px] font-normal text-muted hover:text-ink">
            {t("cancel")}
          </Button>
        </>
      ) : null}
      {children}
    </section>
  );
}

/** Below the wide layout: « Corriger un stock » over the page, a Drawer on a phone, the Dialog in between. */
export function StockCorrectionOverlay() {
  const t = useTranslations("stock");
  const correction = useContext(CorrectionContext);
  const wide = useIsWide();
  if (!correction || wide) return null;
  const staged = correction.staged;
  return (
    <Overlay
      open={staged !== null}
      onOpenChange={(open) => {
        if (!open && !correction.busy) correction.cancel();
      }}
      title={t("panelTitle")}
      closeLabel={t("closeLabel")}
      footer={staged ? <SaveButton correction={correction} staged={staged} /> : null}
    >
      {staged ? (
        <>
          <ChangeLine correction={correction} staged={staged} />
          <CorrectionFields correction={correction} staged={staged} />
          <ThresholdField key={staged.listingId} correction={correction} staged={staged} />
        </>
      ) : null}
    </Overlay>
  );
}
