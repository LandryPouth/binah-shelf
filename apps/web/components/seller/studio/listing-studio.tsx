"use client";

import type { DraftMissingCode, IsbnSuggestion, ListingDraft, SellerEdition } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { isbn13Of, PHOTO_RULES } from "@binah/shared";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Link, useRouter } from "@/i18n/navigation";
import { errorText, validationText } from "@/lib/api-errors";
import { type BookValues, bookOf, EMPTY_BOOK, isEmptyBook } from "@/lib/book-fields";
import { DraftSaver, type SaveState } from "@/lib/draft-autosave";
import { useTrackLoading } from "@/lib/loading";
import {
  applyPatch,
  discardDraft,
  draftErrors,
  isEmptyPatch,
  mergePatch,
  publishDraft,
  readDraft,
  saveBodyOf,
  saveDraft,
  shapeErrors,
  STUDIO_STEPS,
  type StudioPatch,
  type StudioStep,
  targetOf,
  valuesOfDraft,
} from "@/lib/listing-drafts";
import { deleteListing, withdrawListing } from "@/lib/my-books";
import { routes } from "@/lib/navigation";
import { type BookRefusal, type CopyValues, copyRefusalTexts, readPrice, readRefusal } from "@/lib/seller-listings";
import type { MySuspension } from "@/lib/shops";
import { readMySuspension } from "@/lib/shops-client";
import { BookFields, type IsbnLookupView } from "../book-fields";
import { FactsReport } from "../facts-report";
import { FACT_FIELDS, factsShown, lockedFields, locks, lookUpIsbn, valuesOfFacts } from "@/lib/isbn-facts";
import { CopyFields } from "../copy-fields";
import { coverImageOf } from "@/lib/edition-covers";
import { COVER_POLL_MS, coverBoxHidden, coverMayCount, EditionCover, useEditionCover } from "../edition-cover";
import { ListingPhotos, type PhotosState } from "../listing-photos";
import { TableOfContentsPhoto, type TableOfContentsState } from "../table-of-contents-photo";
import { ListingPreview } from "../listing-preview";
import { OtherTitleField } from "../other-title-field";
import { SaveIndicator } from "./save-indicator";
import { useLeaveGuard } from "../../storefront/use-leave-guard";
import { SuspendedNotice } from "../suspended-state";
import { ClearBook, previewOf, Section } from "./studio-parts";

type Busy = "publish" | "discard" | "remove" | "withdraw";
type Confirm = "discard" | "remove" | "removeListing" | "withdraw";

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** Moves the keyboard to a field of the studio (a line of « Ce qu'il manque »): the field itself, else the first one of its group. */
function focusField(elementId: string) {
  const element = document.getElementById(elementId);
  if (!element) return;
  const focusable = element.matches("input,textarea,button,[tabindex]")
    ? element
    : (element.querySelector<HTMLElement>("input:not([type=file]),textarea,button") ?? element.closest("fieldset,section")?.querySelector<HTMLElement>("input,textarea,button"));
  (focusable ?? element).focus();
  (focusable ?? element).scrollIntoView?.({ block: "center" });
}

/**
 * The one studio (story 15-06) that writes a new copy and changes an existing one: four steps, the
 * same for both — 1 « Le livre », 2 « L'exemplaire », 3 « Photos » (15-01's cover box, 15-02's main
 * photo), 4 « Vérifier et publier ». At 1440 px the step list on the left, the step in the middle,
 * the live preview on the right; at 390 px one step per screen, a step bar at the top, « Précédent »
 * / « Suivant » at the bottom, the preview in the last step. Every step is open at any time.
 * Every field is saved as it is typed (`DraftSaver`): 800 ms after the last keystroke, at once on a
 * step change and on leaving the page; the indicator says where the save stands. Half filled is
 * fine: each field keeps its error under it, and step 4 lists what is still missing, each line a
 * link to its field; « Publier » waits until the list is empty (the API checks again). A published
 * copy changes only on « Publier les modifications ».
 */
/** The network's state, as the shell's offline notice reads it. */
function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function ListingStudio({
  draft: initial,
  shopName,
  photosAvailable = true,
  suspension: suspendedAtOpening = null,
  shopRateBps = null,
}: {
  draft: ListingDraft;
  shopName: string;
  photosAvailable?: boolean;
  /** The shop's suspension when the page was read (story 10-03): the studio says so, as « Mes livres » does. */
  suspension?: MySuspension;
  /** The shop's share of the service fee (story 08-12), for what the preview says the seller receives. */
  shopRateBps?: number | null;
}) {
  const t = useTranslations("studio");
  const tForm = useTranslations("listingForm");
  const tBooks = useTranslations("myBooks.editor");
  const tAll = useTranslations();
  const tRequests = useTranslations("requests.form");
  const router = useRouter();
  // The top loading bar around « Publier », « Retirer », « Supprimer » and « Abandonner » (story 16-02); the autosave stays quiet.
  const trackLoading = useTrackLoading();
  const id = useId();
  const [draft, setDraft] = useState(initial);
  const [values, setValues] = useState(() => valuesOfDraft(initial));
  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  }, [values]);
  const [filled, setFilled] = useState(false);
  const [step, setStep] = useState<StudioStep>("book");
  const [saveState, setSaveState] = useState<SaveState>({ kind: "saved", at: null });
  const [photosBusy, setPhotosBusy] = useState(false);
  // On its way or failed (with its « Réessayer »): only on screen, a remount would drop it.
  const photosHeldRef = useRef(false);
  const [photosFailed, setPhotosFailed] = useState(false);
  // Story 11-05: « Table des matières (si possible) », on its way or failed (both stop « Publier »).
  const [tocBusy, setTocBusy] = useState(false);
  const [tocFailed, setTocFailed] = useState(false);
  const tocHeldRef = useRef(false);
  const [mainUrl, setMainUrl] = useState<string | null>(null);
  // A conflict re-reads the photos, and the table of contents, from the other device's draft.
  const [photosRound, setPhotosRound] = useState(0);
  const [tocRound, setTocRound] = useState(0);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [suspension, setSuspension] = useState<MySuspension>(suspendedAtOpening);
  // A write refused with SHOP_NOT_APPROVED: a shop suspended meanwhile reads its suspension (10-03's band), any other the sentence.
  function refused() {
    void readMySuspension().then((found) => {
      if (found) {
        setSuspension(found);
        setFormError(null);
      } else setFormError(tAll("errors.SHOP_NOT_APPROVED"));
    });
  }
  const [refusal, setRefusal] = useState<BookRefusal | null>(null);
  const [attempt, setAttempt] = useState(0);

  // The server's current draft, with the seller's unsent changes on top.
  function showCurrent(current: ListingDraft, unsent: StudioPatch) {
    const next = applyPatch(valuesOfDraft(current), unsent);
    // Read at once by the photos' own report, before the next render (review round 2 P3).
    valuesRef.current = next;
    setDraft(current);
    setValues(next);
    // Each starts again from the current draft's only when the seller has no change of their own
    // waiting and nothing is uploading or failed: a remount would drop both.
    if (!unsent.photos && !photosHeldRef.current) setPhotosRound((n) => n + 1);
    if (unsent.tableOfContents === undefined && !tocHeldRef.current) setTocRound((n) => n + 1);
  }

  const [saver] = useState(
    // oxlint-disable-next-line react/refs -- `valuesRef` is read when a save leaves (a timer, an event), never during render.
    () =>
      new DraftSaver<StudioPatch, ListingDraft>({
        revision: initial.revision,
        send: (patch, revision, keepalive) => saveDraft(initial.id, saveBodyOf(patch, valuesRef.current.book.language), revision, keepalive),
        merge: mergePatch,
        isEmpty: isEmptyPatch,
        onState: setSaveState,
        onSaved: setDraft,
        onConflict: (other, unsent) => {
          showCurrent(other, unsent);
          toast.info(t("conflict"));
        },
        // Most likely the seller's own save, whose answer was lost: shown, without the sentence.
        onRefresh: (current, unsent) => showCurrent(current, unsent),
        onStop: (reason) => {
          // signedOut: the page asks for the session again; removed: the page shows « Retiré par Binah Shelf » (story 10-04).
          if (reason === "signedOut" || reason === "removed") router.refresh();
          else if (reason === "refused") refused();
          else setFormError(t("errors.gone"));
        },
      }),
  );

  // Leaving the page (another tab, the phone locked, closed): what waits leaves with keepalive. Back online: it leaves again.
  useEffect(() => {
    saver.revive();
    const leave = () => void saver.flush(true);
    const hidden = () => document.visibilityState === "hidden" && leave();
    const online = () => void saver.retry();
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("online", online);
      saver.close();
    };
  }, [saver]);


  // Offline, or a save failed: what was typed is only in memory, so a link inside the app asks first (review round 2 P1).
  // A change still waiting its 800 ms while the network is gone asks too: its keepalive could not leave (review round 3 P3).
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [leaving, setLeaving] = useState<string | null>(null);
  useLeaveGuard(saveState.kind === "offline" || saveState.kind === "failed" || (saveState.kind === "saving" && !online), setLeaving);

  const update = useCallback(
    (patch: StudioPatch) => {
      setValues((current) => applyPatch(current, patch));
      setRefusal(null);
      setFormError(null);
      saver.change(patch);
    },
    [saver],
  );

  const changeBook = (patch: Partial<BookValues>) => {
    // A new title or author is another book: the suggestion tapped no longer says which.
    const another = "title" in patch || "author" in patch;
    if (another) setFilled(false);
    update({ book: patch, ...(another && valuesRef.current.fromEditionId !== null && { fromEditionId: null }) });
  };
  const pickBook = (edition: SellerEdition) => {
    setFilled(true);
    update({ book: bookOf(edition), fromEditionId: edition.id });
  };
  const clearBook = () => {
    setFilled(false);
    update({ book: EMPTY_BOOK, fromEditionId: null, isbnLookup: null });
  };

  // « L'ISBN d'abord » (story 15-07): a complete valid ISBN is looked up, once; what the lookup said
  // is kept by the draft (`isbnLookup`), so a draft reopened elsewhere shows the same locks without
  // asking again. UNKNOWN is never kept: « Réessayer » asks again.
  const isbn13 = isbn13Of(values.book.isbn);
  const kept = values.isbnLookup;
  // A book picked from the catalogue's suggestions is already the catalogue's answer: no lookup.
  const picked = values.fromEditionId !== null;
  // MISMATCH: the lookup answered another book than the title typed; settled, nothing locked (review round 3 P2-1).
  const [asked, setAsked] = useState<{ isbn: string; status: "LOADING" | "UNKNOWN" | "MISMATCH" } | null>(null);
  const [lookupRound, setLookupRound] = useState(0);
  useEffect(() => {
    if (!isbn13 || kept || picked) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setAsked({ isbn: isbn13, status: "LOADING" });
      lookUpIsbn(isbn13, controller.signal).then(
        (answer) => {
          setAsked(null);
          if (answer.status === "NOT_APPROVED") refused();
          // Not answered (or refused): the seller fills the sheet, « Réessayer » asks again.
          if (answer.status === "NOT_APPROVED" || answer.status === "INVALID" || answer.status === "UNKNOWN") return setAsked({ isbn: isbn13, status: "UNKNOWN" });
          const isbnLookup = { status: answer.status, source: answer.source };
          // A title already typed that is another book's: nothing is overwritten nor locked; the
          // publish's ISBN_OTHER_BOOK says it, with « C'est ce livre » (the server's lock decides).
          const typed = sameTitleKey(valuesRef.current.book.title);
          const found = sameTitleKey(answer.edition?.title ?? answer.facts?.title ?? "");
          if (typed && found && typed !== found) return setAsked({ isbn: isbn13, status: "MISMATCH" });
          // The source line says where the facts come from; « Tout reste modifiable » (15-06) would contradict the lock.
          setFilled(false);
          if (answer.status === "CATALOGUE" && answer.edition) {
            update({ book: { ...bookOf(answer.edition), rayon: valuesRef.current.book.rayon ?? answer.edition.rayon }, fromEditionId: answer.edition.id, isbnLookup });
          } else if (answer.status === "FOUND" && answer.facts) {
            update({ book: valuesOfFacts(answer.facts), fromEditionId: null, isbnLookup });
          } else update({ isbnLookup });
        },
        () => undefined, // aborted: the ISBN changed meanwhile
      );
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isbn13, kept, picked, lookupRound, update, tAll]);
  const lookupView: IsbnLookupView = !isbn13 || (picked && !kept)
    ? { status: "IDLE" }
    : kept
      ? kept.status === "CATALOGUE" || kept.status === "FOUND"
        ? { status: kept.status, source: kept.source }
        : { status: kept.status === "NONE" ? "NONE" : "IDLE" }
      : asked?.isbn === isbn13 && asked.status === "UNKNOWN"
        ? { status: "UNKNOWN", retry: () => {
            setAsked(null);
            setLookupRound((n) => n + 1);
          } }
        : asked?.isbn === isbn13 && asked.status === "MISMATCH"
          ? { status: "IDLE" }
          : { status: "LOADING" };
  const locked = lockedFields(kept, values.book);
  // A locked ISBN is read-only (review 15-07, P3: never an overlay per keystroke). « Changer l'ISBN »
  // asks first, then erases it with the facts it filled, and the new one typed is looked up.
  // « Pas d'ISBN ? » erases it alone: the facts unlocked, values kept.
  const [askingIsbnChange, setAskingIsbnChange] = useState(false);
  const changeIsbn = (isbn: string) => {
    const same = isbn13Of(isbn) !== null && isbn13Of(isbn) === isbn13;
    update({ book: { isbn }, ...(!same && kept && { isbnLookup: null }) });
  };
  // The catalogue's hint goes with the ISBN: it names an edition by that ISBN, and a hint would stop the next ISBN's lookup.
  const eraseIsbn = () => update({ book: { isbn: "" }, fromEditionId: null, isbnLookup: null });
  const confirmIsbnChange = () => {
    setAskingIsbnChange(false);
    setFilled(false);
    const cleared: Partial<BookValues> = { isbn: "" };
    for (const field of Object.values(FACT_FIELDS)) if (locked.has(field)) Object.assign(cleared, { [field]: field === "language" ? null : "" });
    update({ book: cleared, fromEditionId: null, isbnLookup: null });
    // After the overlay gives the focus back: the ISBN field, now editable.
    setTimeout(() => document.getElementById(`${id}-book-isbn`)?.focus(), 0);
  };
  // « L'ISBN se complète en tapant » (story 15-09): a suggestion tapped sets the ISBN, and 15-07's
  // lookup fills and locks the sheet (the catalogue's answer). A sheet already holding another
  // book's title asks first, as « Changer l'ISBN » does, then erases what it held.
  const [pendingIsbnPick, setPendingIsbnPick] = useState<IsbnSuggestion | null>(null);
  const applyIsbnPick = (suggestion: IsbnSuggestion, erase: boolean) => {
    setFilled(false);
    const book: Partial<BookValues> = { isbn: suggestion.isbn };
    if (erase) for (const field of Object.values(FACT_FIELDS)) Object.assign(book, { [field]: field === "language" ? null : "" });
    update({ book, fromEditionId: null, isbnLookup: null });
  };
  const pickIsbn = (suggestion: IsbnSuggestion) => {
    const typedTitle = sameTitleKey(valuesRef.current.book.title);
    if (typedTitle && typedTitle !== sameTitleKey(suggestion.title)) return setPendingIsbnPick(suggestion);
    applyIsbnPick(suggestion, false);
  };
  const confirmIsbnPick = () => {
    const suggestion = pendingIsbnPick;
    setPendingIsbnPick(null);
    if (suggestion) applyIsbnPick(suggestion, true);
  };
  const changeCopy = (patch: Partial<CopyValues>) => update({ copy: patch });
  const photosChanged = useCallback(
    (state: PhotosState) => {
      setPhotosBusy(state.busy);
      photosHeldRef.current = state.busy || state.failed;
      setPhotosFailed(state.failed);
      setMainUrl(state.main);
      const saved = valuesRef.current.photos;
      if (!sameIds(saved.ids, state.ids) || saved.mainUploadId !== state.mainUploadId) update({ photos: { ids: state.ids, mainUploadId: state.mainUploadId } });
    },
    [update],
  );
  const tableOfContentsChanged = useCallback(
    (state: TableOfContentsState) => {
      setTocBusy(state.busy);
      setTocFailed(state.failed);
      tocHeldRef.current = state.busy || state.failed;
      // On its way or failed: nothing to save yet; ready or removed: saved when it differs.
      if (state.busy || state.failed) return;
      if (valuesRef.current.tableOfContents !== state.uploadId) update({ tableOfContents: state.uploadId });
    },
    [update],
  );

  // Story 15-08: asked again every 4 s while the photos step is open, every 15 s otherwise.
  const cover = useEditionCover(isbn13Of(values.book.isbn), step === "photos");
  const coverImage = cover && cover.status !== "LOADING" && cover.status !== "LATER" ? coverImageOf(cover) : null;
  const coverKept = coverImage !== null && values.useEditionCover;
  // Kept while on its way (PENDING), the cover already takes one of the 6 places (never the 1).
  const coverTakesPlace = coverMayCount(cover) && values.useEditionCover;

  // A hidden box still ticked takes one of the 6 places (the server counts a kept cover whatever its
  // state): with the limit reached, « Publier » would stay closed with nothing to untick, and
  // `publish()` never runs. Unticked then, and only then: below the limit a passing failure (UNKNOWN)
  // keeps the box, the cover may still come.
  const hiddenCoverOverLimit =
    values.useEditionCover &&
    coverBoxHidden(cover, { change: draft.listingId !== null }) &&
    values.photos.ids.length + (values.tableOfContents ? 1 : 0) >= PHOTO_RULES.max;

  // A cover that arrives by itself is no save, so `missing` still says « une photo »: read again from
  // the server, the only judge of what may be published, once per ISBN found. Only between saves (a
  // save sent since then answers its own `missing`), and only `missing` is taken, for the revision
  // on screen: nothing typed is touched, and no revision is made for the autosave to conflict with.
  // Another revision (saved on another device) with nothing unsent: the server's draft is taken, as
  // on a save's conflict.
  const coverFoundFor = cover?.status === "FOUND" ? isbn13 : null;
  const missingReadFor = useRef<string | null>(null);
  const settled = saveState.kind === "saved";
  const lacksPicture = draft.missing.includes("PICTURES");
  useEffect(() => {
    // A write to the server's draft, not a value to derive.
    // oxlint-disable-next-line react/set-state-in-effect
    if (hiddenCoverOverLimit && settled && lacksPicture) update({ useEditionCover: false });
  }, [hiddenCoverOverLimit, settled, lacksPicture, update]);
  const shownRevision = draft.revision;
  useEffect(() => {
    if (!coverFoundFor || !settled || !lacksPicture || missingReadFor.current === coverFoundFor) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let until = 0;
    let reading = false;
    const read = async () => {
      reading = true;
      const fresh = await readDraft(initial.id);
      reading = false;
      if (!current) return;
      if (fresh === "refused") return window.removeEventListener("online", again);
      if (!fresh) {
        if (Date.now() < until) timer = setTimeout(() => void read(), COVER_POLL_MS.open);
        return;
      }
      missingReadFor.current = coverFoundFor;
      if (fresh.revision === shownRevision) setDraft((shown) => (shown.revision === fresh.revision ? { ...shown, missing: fresh.missing } : shown));
      else if (fresh.revision > shownRevision && !saver.dirty) {
        saver.adopt(fresh.revision);
        showCurrent(fresh, {});
        toast.info(t("conflict"));
      }
    };
    // At once, and again when the connection returns, even once given up.
    function again() {
      if (missingReadFor.current === coverFoundFor) return;
      until = Date.now() + COVER_POLL_MS.for;
      if (reading) return;
      clearTimeout(timer);
      void read();
    }
    window.addEventListener("online", again);
    again();
    return () => {
      current = false;
      clearTimeout(timer);
      window.removeEventListener("online", again);
    };
    // `showCurrent` and `t` are new on each render and read only when the answer comes.
  }, [coverFoundFor, settled, lacksPicture, initial.id, shownRevision, saver]); // eslint-disable-line react-hooks/exhaustive-deps

  // The errors said under the fields: the draft's own (as saved), a shape the API would refuse, a publish refusal.
  const saved = draftErrors(draft);
  const shape = shapeErrors(values);
  const bookErrors = { ...saved.book, ...shape.book, ...refusal?.book };
  const copyErrors = { ...saved.fields, ...shape.copy, ...refusal?.fields };
  const copyTexts = copyRefusalTexts([...(saved.refusals ?? []), ...(refusal?.refusals ?? [])], (one) => validationText(tAll, one));
  const otherError = refusal?.otherTitle ?? saved.otherTitle;

  const isChange = draft.listingId !== null;
  // The request this new copy answers (story 11-09): hidden at once on « Ne plus lier », before the save comes back.
  const [unlinked, setUnlinked] = useState(false);
  const request = unlinked ? null : draft.request;
  const unlinkRequest = () => {
    setUnlinked(true);
    update({ requestId: null });
  };
  // Said before « Publier » (review 11-09): this copy, as saved, will not answer the request.
  const requestMismatch = request?.mismatch === "BOOK" ? t("request.otherBook") : request?.mismatch === "CONDITION" ? t("request.otherCondition", { accepted: tRequests(`conditions.${request.acceptedCondition}`) }) : null;
  const publishLabel = draft.listingStatus === "PUBLISHED" ? t("publishChange") : t("publishNew");
  const missing = draft.missing;
  const ready = missing.length === 0 && !photosBusy && !photosFailed && !tocBusy && !tocFailed;
  const title = values.book.title.trim() || t("untitled");

  const goTo = (next: StudioStep, field?: string) => {
    setStep(next);
    void saver.flush();
    // The step's fields are on screen on the next frame (a click's render is synchronous).
    if (field) requestAnimationFrame(() => focusField(`${id}-${field}`));
    else window.scrollTo?.({ top: 0, behavior: "smooth" });
  };
  const stepIndex = STUDIO_STEPS.indexOf(step);

  const leave = (message: string) => {
    saver.dispose();
    toast.success(message);
    router.push(routes.sellerBooks);
    router.refresh();
  };

  async function publish() {
    if (busy) return;
    setBusy("publish");
    setFormError(null);
    // The box not shown (no ISBN, no cover; not known now for a new copy): the copy does not keep a
    // cover the seller never saw (story 15-08 review round 1 P1). A change keeps its cover through a
    // passing lookup failure (review round 2 P2).
    if (values.useEditionCover && coverBoxHidden(cover, { change: isChange })) update({ useEditionCover: false });
    await saver.flush();
    if (saver.dirty) {
      setBusy(null);
      setFormError(t("errors.notSaved"));
      return;
    }
    const outcome = await trackLoading(publishDraft(draft.id));
    setBusy(null);
    setAttempt((n) => n + 1);
    if (outcome.ok) return leave(isChange ? t("toasts.changed", { title: outcome.listing.book.title }) : t("toasts.published", { title: outcome.listing.book.title }));
    if (outcome.signedOut) return router.refresh();
    if (outcome.code === "SHOP_NOT_APPROVED") return refused();
    // The owner removed the copy while the studio was open (story 10-04): the page shows « Retiré par Binah Shelf ».
    if (outcome.code === "LISTING_REMOVED") return router.refresh();
    if (outcome.missing) {
      setDraft((current) => ({ ...current, missing: outcome.missing ?? current.missing }));
      return;
    }
    // Saved meanwhile elsewhere with an ISBN nobody looked up (review 15-07 round 3, P3): the draft
    // as it now is is shown, so the next « Publier » publishes what the seller sees.
    const changed = outcome.code === "DRAFT_CHANGED" ? (outcome.details as { draft?: ListingDraft } | undefined)?.draft : undefined;
    if (changed) {
      saver.adopt(changed.revision);
      showCurrent(changed, {});
      setStep("book");
    }
    const read = readRefusal({ code: outcome.code, details: outcome.details });
    if (read) {
      setRefusal(read);
      const first = Object.keys(read.book).length || read.isbnOther || read.otherTitle ? "book" : read.fields.photos ? "photos" : "copy";
      setStep(first);
    }
    setFormError(outcome.code === "RATE_LIMITED" ? t("errors.rateLimited") : outcome.code === "OFFLINE" ? t("errors.failed") : errorText(tAll, { code: outcome.code, details: outcome.details }));
  }

  async function run(action: Confirm) {
    setConfirm(null);
    if (busy) return;
    if (action === "withdraw" && draft.listingId) {
      setBusy("withdraw");
      const outcome = await trackLoading(withdrawListing(draft.listingId));
      setBusy(null);
      if (outcome.ok) {
        toast.success(tBooks("toasts.withdrawn", { title }));
        setDraft((current) => ({ ...current, listingStatus: "WITHDRAWN" }));
        router.refresh();
      } else setFormError(t("errors.failed"));
      return;
    }
    if (action === "removeListing" && draft.listingId) {
      setBusy("remove");
      saver.dispose();
      const outcome = await trackLoading(deleteListing(draft.listingId));
      setBusy(null);
      if (outcome.ok) return leave(tBooks("toasts.removed", { title }));
      saver.revive();
      setFormError(outcome.form ? tBooks(`formErrors.${outcome.form}`) : t("errors.failed"));
      return;
    }
    setBusy(action === "discard" ? "discard" : "remove");
    saver.dispose();
    const done = await trackLoading(discardDraft(draft.id));
    setBusy(null);
    if (done) return leave(action === "discard" ? t("toasts.discarded") : t("toasts.removed"));
    saver.revive();
    setFormError(t("errors.failed"));
  }

  // A line of « Ce qu'il manque » holding the focus may leave by itself (the cover arrives): the
  // focus goes to the list's block, never lost. The ref's cleanup runs while the line is still there.
  const missingBlock = useRef<HTMLDivElement>(null);
  const focusedLineLeft = useRef(false);
  const lineRef = useCallback(
    (line: HTMLButtonElement | null) => () => {
      if (line && document.activeElement === line) focusedLineLeft.current = true;
    },
    [],
  );
  useLayoutEffect(() => {
    if (!focusedLineLeft.current) return;
    focusedLineLeft.current = false;
    missingBlock.current?.focus();
  });

  const stepTitle = (key: StudioStep) => t(`steps.${key}`);
  const missingLine = (code: DraftMissingCode) => {
    const target = targetOf(code, { ...saved, ...refusal, book: bookErrors, fields: copyErrors });
    return (
      <li key={code}>
        <Button
          ref={lineRef}
          type="button"
          variant="bare"
          onClick={() => goTo(target.step, target.field)}
          className="h-auto min-h-11 justify-start rounded-sm px-0 text-left text-[15px] text-accent underline-offset-4 hover:underline"
        >
          {t(`missing.${code}`)}
        </Button>
      </li>
    );
  };

  const preview = (
    <ListingPreview
      edition={previewOf(values.book)}
      condition={values.copy.condition}
      priceXaf={readPrice(values.copy.price)}
      shopName={shopName}
      shopRateBps={shopRateBps}
      photoUrl={mainUrl ?? (coverKept ? coverImage : null)}
      photoIsCover={!mainUrl && coverKept}
    />
  );

  return (
    <div data-slot="listing-studio" data-step={step}>
      {suspension ? (
        <div className="mb-6">
          <SuspendedNotice since={suspension.since} reason={suspension.reason} />
        </div>
      ) : null}
      <header className="mb-6 desktop:mb-10">
        <p className="text-[13px] text-muted">
          <Link href={routes.sellerBooks} className={cn("rounded-sm text-muted underline-offset-4 hover:underline", focusRing)}>
            {t("crumb")}
          </Link>{" "}
          · {isChange ? t("crumbChange") : t("crumbNew")}
        </p>
        <h1 className="mt-1.5 font-serif text-[40px] leading-[1.02] font-normal tracking-[-0.01em] text-ink desktop:text-[56px]">{isChange ? t("titleChange") : t("titleNew")}</h1>
        {/* Story 11-09 review: the request « Je l'ai » opened this draft for, and a way to drop it. */}
        {request ? (
          <p data-slot="studio-request" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-ink-2">
            <span>{t("request.for", { title: request.title, count: request.readers })}</span>
            <Button type="button" variant="link" className={cn("h-auto p-0 text-[14px]", focusRing)} onClick={unlinkRequest}>
              {t("request.unlink")}
            </Button>
          </p>
        ) : null}
      </header>

      {/* The step bar (390 px) and the indicator, floating at the top while the seller scrolls. */}
      <div className="sticky top-16 z-20 mb-6 flex flex-wrap items-center justify-between gap-x-4 rounded-full px-4 glass-bar wide:top-24">
        <p className="text-[13.5px] text-ink wide:hidden">
          <span className="font-mono text-accent">{t("stepOf", { current: stepIndex + 1, total: STUDIO_STEPS.length })}</span> · {stepTitle(step)}
        </p>
        <SaveIndicator state={saveState} onRetry={() => void saver.retry()} className="ml-auto" />
        <div aria-hidden="true" className="flex w-full gap-1 pb-2 wide:hidden">
          {STUDIO_STEPS.map((key, index) => (
            <span key={key} className={cn("h-1 flex-1 rounded-full", index <= stepIndex ? "bg-accent" : "bg-line")} />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-7 wide:grid-cols-[180px_minmax(0,1.45fr)_minmax(0,0.95fr)] wide:gap-10">
        <nav aria-label={t("stepsLabel")} className="max-wide:hidden wide:sticky wide:top-44">
          <ol className="flex flex-col gap-1">
            {STUDIO_STEPS.map((key, index) => (
              <li key={key}>
                <Button
                  type="button"
                  variant="bare"
                  aria-current={key === step ? "step" : undefined}
                  onClick={() => goTo(key)}
                  className="h-auto min-h-11 w-full justify-start gap-3 rounded-full px-3 text-left text-[14.5px] text-ink-2 hover:bg-surface aria-[current=step]:bg-ink aria-[current=step]:text-paper"
                >
                  <span className="font-mono text-[12px]">{String(index + 1).padStart(2, "0")}</span>
                  {stepTitle(key)}
                </Button>
              </li>
            ))}
          </ol>
        </nav>

        <div className="min-w-0">
          <div hidden={step !== "book"}>
            <Section number="01" title={stepTitle("book")} aside={isEmptyBook(values.book) ? null : <ClearBook onClear={clearBook} />}>
              <BookFields
                id={`${id}-book`}
                values={values.book}
                errors={bookErrors}
                attempt={attempt}
                filled={filled}
                isbnOther={refusal?.isbnOther ?? null}
                onChange={changeBook}
                onPick={pickBook}
                onNotApproved={() => refused()}
                lookup={lookupView}
                locked={locked}
                onIsbnChange={changeIsbn}
                onAskIsbnChange={locks(kept) && isbn13 ? () => setAskingIsbnChange(true) : undefined}
                onEraseIsbn={locks(kept) ? eraseIsbn : undefined}
                onPickIsbn={pickIsbn}
                onScanIsbn={changeIsbn}
                report={isbn13 ? <FactsReport key={isbn13} isbn={isbn13} facts={factsShown(values.book)} /> : null}
                afterTitle={
                  <OtherTitleField
                    id={`${id}-other-title`}
                    values={values.other}
                    bookLanguage={values.book.language}
                    editionId={values.fromEditionId}
                    error={otherError}
                    attempt={attempt}
                    note={draft.listingStatus === "WITHDRAWN" && !initial.otherTitle ? tForm("otherTitle.afterWithdrawal") : undefined}
                    onChange={(other) => update({ other })}
                  />
                }
              />
            </Section>
          </div>
          <div hidden={step !== "copy"}>
            <Section number="02" title={stepTitle("copy")}>
              <CopyFields
                id={`${id}-copy`}
                values={values.copy}
                errors={copyErrors}
                errorTexts={copyTexts}
                attempt={attempt}
                onChange={changeCopy}
                editionId={values.fromEditionId}
                quantityLocked={isChange}
              />
            </Section>
          </div>
          <div hidden={step !== "photos"} id={`${id}-photos-section`} tabIndex={-1} className="outline-none">
            <Section number="03" title={stepTitle("photos")}>
              <ListingPhotos
                key={photosRound}
                id={`${id}-photos`}
                available={photosAvailable}
                initial={draft.photos.map((photo) => ({ ...photo, isMain: photo.id === draft.mainUploadId }))}
                onChange={photosChanged}
                error={copyErrors.photos ? (copyTexts.photos ?? tForm(`errors.${copyErrors.photos}`)) : undefined}
                attempt={attempt}
                cover={{
                  box: <EditionCover id={`${id}-cover`} lookup={cover} use={values.useEditionCover} onUse={(use) => update({ useEditionCover: use })} />,
                  shown: coverMayCount(cover),
                  kept: coverTakesPlace,
                }}
                reserved={values.tableOfContents || tocBusy || tocFailed ? 1 : 0}
              />
              {/* Story 11-05 (owner decision 5): a new copy's; a change keeps or drops the copy's own, never adds one. */}
              {photosAvailable && (!isChange || values.tableOfContents) ? (
                <TableOfContentsPhoto
                  key={`toc-${tocRound}`}
                  id={`${id}-toc`}
                  initial={draft.tableOfContents}
                  room={PHOTO_RULES.max - values.photos.ids.length - (coverKept ? 1 : 0)}
                  onChange={tableOfContentsChanged}
                />
              ) : null}
            </Section>
          </div>
          <div hidden={step !== "publish"}>
            <Section number="04" title={stepTitle("publish")}>
              <div ref={missingBlock} data-slot="missing" tabIndex={-1} className={cn("mt-4 rounded-sm", focusRing)}>
                {/* Stays in place while its sentence changes, so a screen reader hears it. */}
                <div aria-live="polite">
                  <p className="text-[14.5px] text-ink-2">
                    {missing.length ? t("missing.title") : photosFailed || tocFailed ? tForm("errors.photosFailed") : photosBusy || tocBusy ? tForm("errors.photosBusy") : t("missing.none")}
                  </p>
                </div>
                {missing.length ? (
                  <ul aria-label={t("missing.title")} className="mt-1">
                    {missing.map(missingLine)}
                  </ul>
                ) : null}
              </div>
              {requestMismatch ? (
                <p data-slot="request-mismatch" className="mt-4 rounded-field bg-mist px-3 py-2.5 text-[14px] text-ink-2">
                  {requestMismatch}
                </p>
              ) : null}
              <div className="mt-6 wide:hidden">
                <p className="mb-3 font-serif text-xl text-ink">{tForm("preview.title")}</p>
                {preview}
              </div>
              {formError ? (
                <p key={attempt} role="alert" className="mt-6 text-[14px] text-danger">
                  {formError}
                </p>
              ) : null}
              <div className="mt-6 flex flex-wrap gap-3">
                <Button
                  type="button"
                  disabled={!ready || busy !== null}
                  aria-busy={busy === "publish" || undefined}
                  onClick={() => void publish()}
                  className="h-14 rounded-full px-7 text-base max-desktop:w-full"
                >
                  {busy === "publish" ? t("publishing") : publishLabel}
                </Button>
                {isChange ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => setConfirm("discard")}
                    className="h-14 rounded-full border-line-strong bg-transparent px-7 text-base max-desktop:w-full"
                  >
                    {t("discard")}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => setConfirm("remove")}
                    className="h-14 rounded-full border-line-strong bg-transparent px-7 text-base text-danger max-desktop:w-full"
                  >
                    {t("remove")}
                  </Button>
                )}
                {draft.listingStatus === "PUBLISHED" ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => setConfirm("withdraw")}
                    className="h-14 rounded-full border-line-strong bg-transparent px-7 text-base max-desktop:w-full"
                  >
                    {tBooks("withdraw")}
                  </Button>
                ) : null}
                {draft.listingStatus === "DRAFT" ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => setConfirm("removeListing")}
                    className="h-14 rounded-full border-line-strong bg-transparent px-7 text-base text-danger max-desktop:w-full"
                  >
                    {tBooks("remove")}
                  </Button>
                ) : null}
              </div>
            </Section>
          </div>

          {/* « Précédent » / « Suivant » at the bottom of a phone's step. */}
          <div className="flex gap-3 wide:hidden">
            {stepIndex > 0 ? (
              <Button type="button" variant="outline" onClick={() => goTo(STUDIO_STEPS[stepIndex - 1]!)} className="h-12 flex-1 rounded-full border-line-strong bg-transparent">
                {t("previous")}
              </Button>
            ) : null}
            {stepIndex < STUDIO_STEPS.length - 1 ? (
              <Button type="button" onClick={() => goTo(STUDIO_STEPS[stepIndex + 1]!)} className="h-12 flex-1 rounded-full">
                {t("next")}
              </Button>
            ) : null}
          </div>
        </div>

        <aside aria-label={tForm("preview.title")} className="max-wide:hidden wide:sticky wide:top-44">
          {preview}
        </aside>
      </div>

      <AlertOverlay
        open={askingIsbnChange}
        onOpenChange={setAskingIsbnChange}
        title={tAll("isbnFirst.change.title")}
        description={tAll("isbnFirst.change.description")}
        cancelLabel={tAll("isbnFirst.change.cancel")}
        confirmLabel={tAll("isbnFirst.change.confirm")}
        destructive
        onConfirm={confirmIsbnChange}
      />
      <AlertOverlay
        open={pendingIsbnPick !== null}
        onOpenChange={(open) => !open && setPendingIsbnPick(null)}
        title={tAll("isbnFirst.suggest.replace.title")}
        description={tAll("isbnFirst.suggest.replace.description")}
        cancelLabel={tAll("isbnFirst.suggest.replace.cancel")}
        confirmLabel={tAll("isbnFirst.suggest.replace.confirm")}
        destructive
        onConfirm={confirmIsbnPick}
      />
      <AlertOverlay
        open={leaving !== null}
        onOpenChange={(open) => !open && setLeaving(null)}
        title={t("leaveConfirm.title")}
        description={t("leaveConfirm.description")}
        cancelLabel={t("leaveConfirm.cancel")}
        confirmLabel={t("leaveConfirm.confirm")}
        destructive
        onConfirm={() => {
          const href = leaving;
          setLeaving(null);
          if (!href) return;
          // The href the guard caught already carries its language: the app router leaves it as it is (16-02).
          if (href.startsWith("/")) router.push(href);
          else window.location.assign(href);
        }}
      />
      <AlertOverlay
        open={confirm === "discard"}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={t("discardConfirm.title")}
        description={t("discardConfirm.description", { title })}
        cancelLabel={t("discardConfirm.cancel")}
        confirmLabel={t("discardConfirm.confirm")}
        destructive
        onConfirm={() => void run("discard")}
      />
      <AlertOverlay
        open={confirm === "remove"}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={t("removeConfirm.title")}
        description={t("removeConfirm.description", { title })}
        cancelLabel={t("removeConfirm.cancel")}
        confirmLabel={t("removeConfirm.confirm")}
        destructive
        onConfirm={() => void run("remove")}
      />
      <AlertOverlay
        open={confirm === "removeListing"}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={tBooks("removeConfirm.title")}
        description={tBooks("removeConfirm.description", { title })}
        cancelLabel={tBooks("removeConfirm.cancel")}
        confirmLabel={tBooks("removeConfirm.confirm")}
        destructive
        onConfirm={() => void run("removeListing")}
      />
      <AlertOverlay
        open={confirm === "withdraw"}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={tBooks("withdrawConfirm.title", { title })}
        description={tBooks("withdrawConfirm.description")}
        cancelLabel={tBooks("withdrawConfirm.cancel")}
        confirmLabel={tBooks("withdrawConfirm.confirm")}
        onConfirm={() => void run("withdraw")}
      />
    </div>
  );
}

/**
 * A title folded the way the server compares titles (`binah_normalise`): case, accents, apostrophes
 * and spaces do not make another book (review 15-07 round 3, P2-1: « L'Etranger » is « L’Étranger »).
 */
function sameTitleKey(title: string): string {
  return title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’‘ʼ`´]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}
