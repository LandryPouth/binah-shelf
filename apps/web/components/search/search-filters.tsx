"use client";

import type { SearchFacetCount, SearchFacets } from "@binah/openapi-client";
import { type BookConditionKey, SEARCH_FILTERS, type SearchSort } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { FieldSet, FieldLegend } from "@binah/ui/components/field";
import { OverlayDrawer } from "@binah/ui/components/overlay";
import { Popover, PopoverContent, PopoverTrigger } from "@binah/ui/components/popover";
import { ScrollArea } from "@binah/ui/components/scroll-area";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { Slider } from "@binah/ui/components/slider";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@binah/ui/components/tooltip";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { SearchDock } from "@/components/search/search-dock";
import { useFilterPreview } from "@/components/search/use-filter-preview";
import { type SearchAddress, searchAddressHref } from "@/lib/search";
import { useFormat } from "@/lib/format";

type Family = "condition" | "price" | "language" | "city" | "store";
type Option = { value: string; label: ReactNode; text: string; count?: number; hint?: string };
type Props = { address: SearchAddress; facets: SearchFacets | null };
/** A filter in force: its words, and the search without it. */
type ActiveFilter = { key: string; label: string; next: SearchAddress };

/** A slider step, in CFA francs: prices are set in hundreds. */
const PRICE_STEP = 100;
/** A long list (cities, shops) shows this many choices, then « Voir plus ». */
const SHORT_LIST = 5;
const DRAWER_FAMILIES: Family[] = ["condition", "price", "language", "city", "store"];

/** The search with one family cleared. */
function clearFamily(address: SearchAddress, family: Family): SearchAddress {
  if (family === "condition") return { ...address, conditions: [] };
  if (family === "price") return { ...address, priceMin: null, priceMax: null };
  return { ...address, [family]: null };
}

/** Every filter of the column and the drawer cleared (« Tout effacer »): the words, the rayon and the order stay. */
function clearFilters(address: SearchAddress): SearchAddress {
  return DRAWER_FAMILIES.reduce(clearFamily, address);
}

const countOf = (list: SearchFacetCount[] | undefined, value: string) => list?.find((entry) => entry.value === value)?.count ?? 0;

/** The labels and choices of every family, from the facets: one source for the column, the chips and the drawer. */
function useFilterOptions(facets: SearchFacets | null) {
  const t = useTranslations("search.filters");
  const tBook = useTranslations("book");
  const format = useFormat();
  const languageLabel = (code: string) => (t.has(`languages.${code}`) ? t(`languages.${code}`) : format.languageName(code));
  const conditionText = (condition: BookConditionKey) => tBook(`conditions.${condition}`);
  return {
    familyLabels: { condition: t("condition"), price: t("price"), language: t("language"), city: t("city"), store: t("store") } satisfies Record<Family, string>,
    languageLabel,
    conditionText,
    cityLabel: (city: string) => t(`cities.${city as "YAOUNDE"}`),
    storeName: (slug: string) => facets?.stores.find((s) => s.slug === slug)?.name ?? slug,
    conditions: SEARCH_FILTERS.conditions.map(
      (value): Option => ({
        value,
        text: conditionText(value),
        label: conditionText(value),
        hint: value === "ACCEPTABLE" ? t("acceptableHint") : undefined,
        count: countOf(facets?.conditions, value),
      }),
    ),
    languages: (facets?.languages ?? []).map(({ value, count }): Option => {
      const text = languageLabel(value);
      return { value, text, label: text, count };
    }),
    cities: SEARCH_FILTERS.cities.map((value): Option => {
      const text = t(`cities.${value}`);
      return { value, text, label: text, count: countOf(facets?.cities, value) };
    }),
    stores: (facets?.stores ?? []).map(({ slug, name, count }): Option => ({ value: slug, text: name, label: name, count })),
    sorts: SEARCH_FILTERS.sorts.map((value): Option => ({ value, text: t(`sorts.${value}`), label: t(`sorts.${value}`) })),
  };
}

/** The filters in force, in the column's order, each with the search without it. */
function useActiveFilters(address: SearchAddress, facets: SearchFacets | null): ActiveFilter[] {
  const format = useFormat();
  const t = useTranslations("search.filters");
  const options = useFilterOptions(facets);
  return [
    ...address.conditions.map((condition) => ({
      key: `condition-${condition}`,
      label: options.conditionText(condition),
      next: { ...address, conditions: address.conditions.filter((c) => c !== condition) },
    })),
    ...(address.priceMin !== null || address.priceMax !== null
      ? [
          {
            key: "price",
            label:
              address.priceMin !== null && address.priceMax !== null
                ? t("priceBetween", { min: format.priceDigits(address.priceMin), max: format.priceDigits(address.priceMax) })
                : address.priceMin !== null
                  ? t("priceFrom", { min: format.priceDigits(address.priceMin) })
                  : t("priceUpTo", { max: format.priceDigits(address.priceMax!) }),
            next: clearFamily(address, "price"),
          },
        ]
      : []),
    ...(address.language ? [{ key: "language", label: options.languageLabel(address.language), next: clearFamily(address, "language") }] : []),
    ...(address.city ? [{ key: "city", label: options.cityLabel(address.city), next: clearFamily(address, "city") }] : []),
    ...(address.store ? [{ key: "store", label: options.storeName(address.store), next: clearFamily(address, "store") }] : []),
  ];
}

/**
 * How many filters fit on the band's one line (`available` px), given each one's width and
 * the gap between them: all of them, or as many as leave room for the « +N » (`more` px) that
 * counts the rest. Pure, so the overflow is tested without a layout engine.
 */
export function fitCount(available: number, widths: number[], gap: number, more: number): number {
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(widths.length - 1, 0);
  if (total <= available) return widths.length;
  let used = more;
  for (let index = 0; index < widths.length; index += 1) {
    used += widths[index]! + gap;
    if (used > available) return index;
  }
  return widths.length;
}

/** The gap between two filters of the band's line (`gap-3.5`). */
const ACTIVE_GAP = 14;

/**
 * The left of the results band on a computer (story 06-02, approved design): « Filtres » with
 * the number in force, « Tout effacer », and the filters in force on one line, each a word
 * whose × removes it alone. What does not fit is counted in a « +N », which opens every filter
 * in force in a glass panel. The line never wraps, so the band never grows.
 */
export function FilterRailHead({ address, facets }: Props) {
  const t = useTranslations("search.filters");
  const router = useRouter();
  const active = useActiveFilters(address, facets);
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(active.length);
  const go = (next: SearchAddress) => router.push(searchAddressHref(next), { scroll: false });
  const labels = active.map((filter) => filter.label).join("|");

  // Fit the line to its width: measured from an unseen copy of every filter, again on resize and once the fonts are in.
  useLayoutEffect(() => {
    const fit = () => {
      const copy = measure.current;
      if (!row.current || !copy) return;
      const items = [...copy.querySelectorAll<HTMLElement>("[data-measure=filter]")].map((item) => item.offsetWidth);
      const more = copy.querySelector<HTMLElement>("[data-measure=more]")?.offsetWidth ?? 0;
      // Not laid out (a phone, where the line is hidden): nothing to fit.
      const available = row.current.clientWidth;
      setShown(available > 0 ? fitCount(available, items, ACTIVE_GAP, more) : items.length);
    };
    fit();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    if (row.current) observer?.observe(row.current);
    void document.fonts?.ready.then(fit);
    return () => observer?.disconnect();
  }, [labels]);

  const hidden = active.length - shown;
  const remove = (filter: ActiveFilter) => {
    // The last one gone, the panel has nothing left to list.
    if (active.length === 1) setOpen(false);
    go(filter.next);
  };
  return (
    <div data-slot="search-rail-head" className="hidden min-w-0 flex-col justify-end gap-2 pr-9 pb-3 desktop:flex">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-serif text-2xl leading-none text-ink">
          {t("title")}
          {active.length ? <sup className="relative ml-0.5 align-baseline font-mono text-[11px] text-accent-strong [bottom:0.7em]">{active.length}</sup> : null}
        </h2>
        {active.length ? (
          <Button variant="bare" type="button" onClick={() => go(clearFilters(address))} className={cn(linkClass, "text-[13px]")}>
            {t("clearAll")}
          </Button>
        ) : null}
      </div>
      <div className="relative min-w-0">
        <div ref={row} className="flex h-[26px] items-center gap-3.5 overflow-hidden whitespace-nowrap">
          {active.length ? (
            <ul aria-label={t("active")} className="contents">
              {active.slice(0, shown).map((filter) => (
                <li key={filter.key} className="shrink-0">
                  <ActiveFilterWord filter={filter} onRemove={() => remove(filter)} />
                </li>
              ))}
            </ul>
          ) : null}
          {hidden > 0 ? (
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="bare"
                  type="button"
                  aria-label={t("moreActive", { count: hidden })}
                  className={cn("h-[26px] shrink-0 text-[13px] font-semibold text-accent-strong hover:underline hover:underline-offset-4", focusRing)}
                >
                  {t("more", { count: hidden })}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" sideOffset={8} className="w-[260px] gap-0 bg-transparent p-0 shadow-none ring-0">
                <div data-slot="active-filters-panel" className="rounded-dialog px-3.5 pt-2.5 pb-3 glass-panel">
                  <ul aria-label={t("active")} className="flex flex-col">
                    {active.map((filter) => (
                      <li key={filter.key}>
                        <ActiveFilterWord filter={filter} onRemove={() => remove(filter)} wide />
                      </li>
                    ))}
                  </ul>
                  <div className="mt-1.5 border-t border-line pt-2.5">
                    <Button
                      variant="bare"
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        go(clearFilters(address));
                      }}
                      className={cn(linkClass, "text-[13px]")}
                    >
                      {t("clearAll")}
                    </Button>
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          ) : null}
        </div>
        {/* An unseen copy of the line, every filter shown, to measure what fits. */}
        <div ref={measure} aria-hidden="true" className="invisible absolute top-0 left-0 flex gap-3.5 whitespace-nowrap">
          {active.map((filter) => (
            <span key={filter.key} data-measure="filter" className="inline-flex items-center gap-1.5 text-[13px] font-medium">
              {filter.label}
              <Cross />
            </span>
          ))}
          <span data-measure="more" className="text-[13px] font-semibold">
            {t("more", { count: active.length })}
          </span>
        </div>
      </div>
    </div>
  );
}

/** One filter in force: its words in the accent and a ×, no frame (`wide`: a row of the « +N » panel). */
function ActiveFilterWord({ filter, onRemove, wide = false }: { filter: ActiveFilter; onRemove: () => void; wide?: boolean }) {
  const t = useTranslations("search.filters");
  return (
    <Button
      variant="bare"
      type="button"
      aria-label={t("remove", { label: filter.label })}
      onClick={onRemove}
      className={cn(
        "inline-flex items-center gap-1.5 font-medium text-accent-strong hover:underline hover:underline-offset-4 [&_svg]:opacity-70",
        wide ? "h-9 w-full justify-between text-sm" : "h-[26px] text-[13px]",
        focusRing,
      )}
    >
      {filter.label}
      <Cross />
    </Button>
  );
}

/**
 * The filters of a computer (decision of 01/12/2026, approved design): a column under the band,
 * every family open — État, Prix, Langue, Ville, Boutique — each choice a frameless row with what
 * it would leave (the other filters applied). A choice applies at once (a new address: reload,
 * back and share keep it). Held under the band in its own scroll (`ScrollArea`), it slides up
 * with the band when the nav steps aside, its height switched once the slide is over.
 */
export function SearchFilterColumn({ address, facets }: Props) {
  const t = useTranslations("search.filters");
  const tSearch = useTranslations("search");
  const router = useRouter();
  const options = useFilterOptions(facets);
  const go = (next: SearchAddress) => router.push(searchAddressHref(next), { scroll: false });
  const range = facets?.price ?? null;
  // The shop facet lists the best-stocked shops only (review 06-02, P2-2): say so when there are more.
  const storesTotal = facets?.storesTotal ?? options.stores.length;
  return (
    <aside
      aria-label={t("title")}
      data-slot="search-filter-column"
      className={cn(
        "sticky top-[calc(70px+7rem)] hidden h-[calc(100svh-70px-7rem)] pr-7 desktop:block",
        // The slide is the band's (same curve, same time); the height steps once the slide is over, never animated.
        // Both follow the nav: back under it when a focus inside brings it back.
        "[transition:translate_300ms_ease-out,height_0s] [html[data-bars-hidden]:not(:has([data-slot=top-nav]:focus-within))_&]:[transition:translate_300ms_ease-out,height_0s_300ms]",
        "[html[data-bars-hidden]:not(:has([data-slot=top-nav]:focus-within))_&]:h-[calc(100svh-7rem)] [html[data-bars-hidden]:not(:has([data-slot=top-nav]:focus-within))_&]:-translate-y-[70px] motion-reduce:transition-none",
      )}
    >
      <ScrollArea className="h-full">
        <div className="pt-[22px] pr-3.5 pb-7">
          <Choices
            label={options.familyLabels.condition}
            multiple
            options={options.conditions}
            selected={address.conditions}
            onChange={(values) => go({ ...address, conditions: SEARCH_FILTERS.conditions.filter((c) => values.includes(c)) })}
            onClear={() => go(clearFamily(address, "condition"))}
          />
          {range && range.min < range.max ? (
            <PriceRange
              key={`${address.priceMin}|${address.priceMax}`}
              address={address}
              range={range}
              onApply={(priceMin, priceMax) => go({ ...address, priceMin, priceMax })}
              onClear={() => go(clearFamily(address, "price"))}
            />
          ) : null}
          {(["language", "city", "store"] as const).map((family) => {
            const list = family === "language" ? options.languages : family === "city" ? options.cities : options.stores;
            return list.length ? (
              <Choices
                key={family}
                label={options.familyLabels[family]}
                options={list}
                selected={address[family] === null ? [] : [address[family]!]}
                // A single value per family (the API's): ticking another replaces it, ticking it again clears it.
                onChange={(values) => go({ ...address, [family]: values.find((v) => v !== address[family]) ?? null })}
                onClear={() => go(clearFamily(address, family))}
                note={family === "store" && storesTotal > list.length ? t("storesLimited", { shown: list.length, total: storesTotal }) : undefined}
              />
            ) : null;
          })}
          <p className="text-xs text-muted">{tSearch("inStockOnly")}</p>
        </div>
      </ScrollArea>
    </aside>
  );
}

/** « Trier : pertinence », a computer's sort: a floating list of the orders (glass), applied at once. */
export function SortMenu({ address }: { address: SearchAddress }) {
  const t = useTranslations("search.filters");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const options = useFilterOptions(null);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="bare"
          type="button"
          className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 pl-2.5 text-[13px] font-medium whitespace-nowrap text-ink-2 hover:text-ink", focusRing)}
        >
          {t("sortLabel", { sort: t(`sorts.${address.sort}`) })}
          <Chevron />
        </Button>
      </PopoverTrigger>
      {/* The popover's own fill outranks the glass utility, so its box stays bare and the glass is the panel inside. */}
      <PopoverContent align="end" sideOffset={8} className="w-[220px] gap-0 bg-transparent p-0 shadow-none ring-0">
        <div data-slot="sort-panel" className="rounded-dialog px-3.5 py-1.5 glass-panel">
          <Choices
            label={t("sort")}
            hideLegend
            options={options.sorts}
            selected={[address.sort]}
            onChange={(values) => {
              const sort = (values.find((v) => v !== address.sort) as SearchSort | undefined) ?? address.sort;
              setOpen(false);
              router.push(searchAddressHref({ ...address, sort }), { scroll: false });
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The filters of a phone (approved design, story 06-02): the dock's « Filtres » pill
 * (`SearchDock`) opens every family, and the order, in a bottom drawer. Choices are staged: each
 * count, and « Voir N livres », says what they would leave before they are applied
 * (`useFilterPreview`).
 */
export function SearchFilterDrawer({ address, total, facets }: Props & { total: number }) {
  const t = useTranslations("search.filters");
  const router = useRouter();
  const [staged, setStaged] = useState(address);
  const [open, setOpen] = useState(false);
  const preview = useFilterPreview(staged, address, { total, facets }, open);
  // The staged filters' counts once known; until then the page's own.
  const options = useFilterOptions(preview.facets ?? facets);
  const range = preview.facets?.price ?? facets?.price ?? null;
  const active = useActiveFilters(address, facets);
  const labels = active.map((filter) => filter.label);
  const showOpen = (next: boolean) => {
    setStaged(address);
    setOpen(next);
  };
  const showLabel = preview.total !== null ? t("show", { count: preview.total }) : preview.failed ? t("countFailed") : t("counting");
  const single = (family: "language" | "city" | "store", list: Option[]) =>
    list.length ? (
      <Choices
        label={options.familyLabels[family]}
        size="drawer"
        options={list}
        selected={staged[family] === null ? [] : [staged[family]!]}
        onChange={(values) => setStaged({ ...staged, [family]: values.find((v) => v !== staged[family]) ?? null })}
      />
    ) : null;

  return (
    <>
      <SearchDock
        label={t("openLabel", {
          hasQuery: address.q === null ? "no" : "yes",
          q: address.q ?? "",
          count: active.length,
          labels: labels.join(", "),
          sort: t(`sorts.${address.sort}`),
        })}
        query={address.q}
        labels={labels}
        count={active.length}
        onOpen={() => showOpen(true)}
      />
      <OverlayDrawer
        open={open}
        onOpenChange={showOpen}
        title={t("title")}
        titleClassName="px-5 pt-3 pb-4 font-serif text-[28px] leading-none font-normal text-ink"
        closeLabel={t("close")}
        slot="search-filter-drawer"
        className="flex max-h-[88svh] flex-col rounded-t-drawer bg-surface pt-3 shadow-dialog"
      >
        <Button variant="bare" type="button" onClick={() => setStaged(clearFilters(staged))} className={cn(linkClass, "absolute top-[38px] right-5 text-[13px]")}>
          {t("clearAll")}
        </Button>
        {/* The body takes what the drawer leaves between its head and its footer, and clips there. */}
        <ScrollArea className="flex min-h-0 flex-1 flex-col overflow-hidden" viewportClassName="h-auto min-h-0 flex-1">
          <div className="px-5 pt-1 pb-2">
            <Choices
              label={options.familyLabels.condition}
              size="drawer"
              multiple
              options={options.conditions}
              selected={staged.conditions}
              onChange={(values) => setStaged({ ...staged, conditions: SEARCH_FILTERS.conditions.filter((c) => values.includes(c)) })}
            />
            {range && range.min < range.max ? (
              <PriceRange
                key={`${staged.priceMin}|${staged.priceMax}|${range.min}|${range.max}`}
                address={staged}
                range={range}
                size="drawer"
                onApply={(priceMin, priceMax) => setStaged({ ...staged, priceMin, priceMax })}
              />
            ) : null}
            {single("language", options.languages)}
            {single("city", options.cities)}
            {single("store", options.stores)}
            <Choices
              label={t("sort")}
              size="drawer"
              options={options.sorts}
              selected={[staged.sort]}
              onChange={(values) => setStaged({ ...staged, sort: (values.find((v) => v !== staged.sort) as SearchSort | undefined) ?? staged.sort })}
            />
          </div>
        </ScrollArea>
        <div data-slot="overlay-footer" className="relative shrink-0 border-t border-line bg-surface px-5 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
          {/* The settled count only, read once it is known: never each « Calcul… » while ticking. */}
          <output className="sr-only">{preview.total !== null ? t("countStatus", { count: preview.total }) : ""}</output>
          <Button
            variant="ink"
            className="h-[50px] w-full rounded-button text-[15px]"
            onClick={() => {
              setOpen(false);
              router.push(searchAddressHref(staged));
            }}
          >
            {showLabel}
          </Button>
        </div>
      </OverlayDrawer>
    </>
  );
}

const linkClass = cn("text-ink-2 underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-current", focusRing);

/**
 * The price: the slider between the results' lowest and highest prices, then two fields kept
 * to their bottom rule (minimum, maximum). Applied when a field is left or confirmed (Enter), or
 * when the slider is let go; a bound at the range's edge is no bound, and a minimum above the
 * maximum swaps them. No histogram (approved design: it read like the removed share bars).
 */
function PriceRange({
  address,
  range,
  onApply,
  onClear,
  size = "column",
}: {
  address: SearchAddress;
  range: { min: number; max: number };
  onApply: (min: number | null, max: number | null) => void;
  onClear?: () => void;
  size?: "column" | "drawer";
}) {
  const format = useFormat();
  const t = useTranslations("search.filters");
  const [value, setValue] = useState<[number, number]>([address.priceMin ?? range.min, address.priceMax ?? range.max]);
  // Written as prices are (« 2 500 »); any non-digit is ignored when read back.
  const [fields, setFields] = useState([format.priceDigits(value[0]), format.priceDigits(value[1])]);
  const apply = ([a, b]: [number, number]) => {
    const [low, high] = a <= b ? [a, b] : [b, a];
    const min = Math.max(low, range.min);
    const max = Math.min(high, range.max);
    if ((min <= range.min ? null : min) === address.priceMin && (max >= range.max ? null : max) === address.priceMax) return;
    onApply(min <= range.min ? null : min, max >= range.max ? null : max);
  };
  const fromFields = () => {
    const [a, b] = fields.map((f) => Number.parseInt(f.replace(/\D/g, ""), 10));
    apply([Number.isFinite(a) ? a! : range.min, Number.isFinite(b) ? b! : range.max]);
  };
  const field = (index: 0 | 1, label: string) => (
    <Label className="flex h-8 min-w-0 flex-1 items-baseline gap-0 border-b border-line-strong pt-2 font-mono text-[13px] leading-normal font-normal text-ink select-auto focus-within:border-accent">
      <span className="sr-only">{label}</span>
      <Input
        inputMode="numeric"
        value={fields[index]}
        onChange={(event) => setFields(index === 0 ? [event.target.value, fields[1]!] : [fields[0]!, event.target.value])}
        onBlur={fromFields}
        onKeyDown={(event) => {
          if (event.key === "Enter") fromFields();
        }}
        className="h-auto w-auto min-w-[2ch] rounded-none border-0 bg-transparent p-0 text-[13px] tabular-nums field-sizing-content focus-visible:ring-0 md:text-[13px] dark:bg-transparent"
      />
      {/* « F » right after the number, as the prototype writes a price. */}
      <span aria-hidden="true" className="ml-1 font-sans text-muted">
        {t("currencyShort")}
      </span>
    </Label>
  );
  return (
    <FieldSet className={cn("block", size === "drawer" ? "pb-[22px]" : "pb-[26px]")}>
      <FamilyHead label={t("price")} size={size} onClear={onClear && (address.priceMin !== null || address.priceMax !== null) ? onClear : undefined} />
      <Slider
        className="clear-both mt-0 ml-6 w-[calc(100%-24px)] pt-4"
        min={range.min}
        max={range.max}
        step={PRICE_STEP}
        value={value}
        onValueChange={([a = range.min, b = range.max]) => {
          setValue([a, b]);
          setFields([format.priceDigits(a), format.priceDigits(b)]);
        }}
        onValueCommit={([a = range.min, b = range.max]) => apply([a, b])}
        thumbLabels={[t("priceMin"), t("priceMax")]}
      />
      <div className="mt-2.5 ml-6 flex items-baseline gap-2.5">
        {field(0, t("priceMin"))}
        <span aria-hidden="true" className="text-muted">
          –
        </span>
        {field(1, t("priceMax"))}
      </div>
    </FieldSet>
  );
}

/**
 * One family's choices, each a frameless row (approved design): a tick when chosen, the label,
 * what it would leave (`count`, nothing at 0). No box, no fill, no share bar. Past SHORT_LIST
 * choices, « Voir plus » shows the rest in place (a chosen one always shows). `multiple`: any
 * number; otherwise one choice (ticking it again clears it). A choice that would leave nothing
 * stays listed, disabled, unless it is the chosen one. `drawer`: the phone's taller rows.
 */
function Choices({
  label,
  options,
  selected,
  onChange,
  multiple = false,
  size = "column",
  onClear,
  hideLegend = false,
  note,
}: {
  label: string;
  options: Option[];
  selected: string[];
  onChange: (values: string[]) => void;
  multiple?: boolean;
  size?: "column" | "drawer";
  /** The family's « Effacer », shown while one of its choices is set. */
  onClear?: () => void;
  /** The legend read, not drawn (the sort's panel, whose button already says « Trier »). */
  hideLegend?: boolean;
  /** A line under the choices (the shop list is limited). */
  note?: string;
}) {
  const t = useTranslations("search.filters");
  const [expanded, setExpanded] = useState(false);
  const long = options.length > SHORT_LIST;
  const shown = long && !expanded ? options.filter((option, index) => index < SHORT_LIST || selected.includes(option.value)) : options;
  const toggle = (value: string) => {
    if (selected.includes(value)) onChange(selected.filter((v) => v !== value));
    else onChange(multiple ? [...selected, value] : [value]);
  };
  const drawer = size === "drawer";
  const legendId = useId();
  // One choice: a radio group, one tab stop (the chosen one, else the first that can be
  // chosen), the arrows moving the focus. A choice applies at once (a new search), so the
  // arrows only move; Space or Enter chooses (review 06-02 round 2).
  const radios = !multiple;
  // The tab stop follows the focus the arrows moved (APG), until the group's options change.
  const [focused, setFocused] = useState<string | null>(null);
  const stop = radios
    ? ((focused !== null && shown.some((option) => option.value === focused) ? focused : undefined) ??
      (shown.find((option) => selected.includes(option.value)) ?? shown.find((option) => option.count !== 0))?.value)
    : undefined;
  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    if (!(event.key in keys || event.key === "Home" || event.key === "End")) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]:not(:disabled)")];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (Math.max(at, 0) + keys[event.key]! + items.length) % items.length;
    event.preventDefault();
    items[next]?.focus();
  };
  return (
    <FieldSet className={cn("block", hideLegend ? undefined : drawer ? "pb-[22px]" : "pb-[26px]")}>
      {hideLegend ? (
        <FieldLegend id={legendId} className="sr-only">
          {label}
        </FieldLegend>
      ) : (
        <FamilyHead id={legendId} label={label} size={size} onClear={selected.length ? onClear : undefined} />
      )}
      {/* The hints wait a beat before showing (review P3-9): a pointer crossing the list stays quiet. */}
      <TooltipProvider delayDuration={700}>
        <div className="clear-both flex flex-col" {...(radios ? { role: "radiogroup", "aria-labelledby": legendId, onKeyDown: moveFocus } : {})}>
          {shown.map(({ value, label: name, count, hint }, index) => {
            const on = selected.includes(value);
            // In the column the hint is the row's accessible description, kept in the DOM (sr-only),
            // the tooltip only shows it (review P2-2: a tooltip is no description while closed).
            const hintId = hint && !drawer ? `${legendId}-hint-${index}` : undefined;
            const disabled = count === 0 && !on;
            const row = (
              <Button
                variant="bare"
                key={value}
                type="button"
                role={multiple ? "checkbox" : "radio"}
                aria-checked={on}
                disabled={disabled}
                data-value={value}
                aria-describedby={hintId}
                tabIndex={radios ? (value === stop ? 0 : -1) : undefined}
                onFocus={radios ? () => setFocused(value) : undefined}
                onClick={() => toggle(value)}
                className={cn(
                  "group grid w-full grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-x-2.5 text-left",
                  drawer ? "h-[46px] text-[15px]" : "h-9 text-[13.5px]",
                  on ? "font-medium text-accent-strong" : "text-ink-2 hover:text-ink disabled:cursor-default disabled:text-line-strong",
                  focusRing,
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn("grid place-items-center", on ? "text-accent-strong opacity-100" : "text-ink opacity-0 group-enabled:group-hover:opacity-35")}
                >
                  <Check />
                </span>
                <span className="truncate">
                  {name}
                  {hint && drawer ? <span className="ml-1 text-xs font-normal text-muted">{hint}</span> : null}
                </span>
                {count ? <span className={cn("font-mono text-xs tabular-nums", on ? "text-accent-strong" : "text-muted")}>{count}</span> : <span />}
              </Button>
            );
            // In the column the hint is a tooltip (it was the row's title); the drawer has room to say it.
            // The trigger is a wrapper: a disabled row (a 0) gets no pointer event, and still shows its hint.
            return hint && !drawer ? (
              <Tooltip key={value}>
                <TooltipTrigger asChild>
                  <span data-slot="filter-hint" className="block">
                    {row}
                    <span id={hintId} className="sr-only">
                      {hint}
                    </span>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="right">{`${typeof name === "string" ? name : ""} ${hint}`}</TooltipContent>
              </Tooltip>
            ) : (
              row
            );
          })}
        </div>
      </TooltipProvider>
      {long ? (
        <Button variant="bare" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className={cn(linkClass, "mt-0.5 ml-6 text-[12.5px]")}>
          {expanded ? t("showLess") : t("showMore", { count: options.length - SHORT_LIST })}
        </Button>
      ) : null}
      {note ? <p className="mt-2 ml-6 text-xs text-muted">{note}</p> : null}
    </FieldSet>
  );
}

/**
 * A family's name (the fieldset's legend, a serif word, floated so it can share its line) and,
 * while the family is set, its « Effacer ».
 */
function FamilyHead({ id, label, onClear, size }: { id?: string; label: string; onClear: (() => void) | undefined; size: "column" | "drawer" }) {
  const t = useTranslations("search.filters");
  return (
    <>
      <FieldLegend id={id} className={cn("float-left mb-1 font-serif leading-[1.1] font-normal text-ink", size === "drawer" ? "text-[23px] data-[variant=legend]:text-[23px]" : "text-[21px] data-[variant=legend]:text-[21px]")}>{label}</FieldLegend>
      {onClear ? (
        <Button variant="bare" type="button" aria-label={t("clearFamily", { family: label })} onClick={onClear} className={cn(linkClass, "float-right mt-1 text-xs")}>
          {t("clear")}
        </Button>
      ) : null}
    </>
  );
}

function Chevron() {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function Cross() {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function Check() {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
      <path d="m5 12 5 5 9-10" />
    </svg>
  );
}
