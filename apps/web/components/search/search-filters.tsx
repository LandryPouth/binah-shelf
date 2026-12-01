"use client";

import type { SearchFacetCount, SearchFacets } from "@binah/openapi-client";
import { type BookConditionKey, SEARCH_FILTERS, type SearchSort, xafDigits } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { SearchIcon } from "@binah/ui/components/nav-icons";
import { Overlay } from "@binah/ui/components/overlay";
import { Popover, PopoverContent, PopoverTrigger } from "@binah/ui/components/popover";
import { Slider } from "@binah/ui/components/slider";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { SearchDrawerTrigger } from "@/components/search/search-drawer-trigger";
import { useFilterPreview } from "@/components/search/use-filter-preview";
import { activeFilterCount, type SearchAddress, searchAddressHref } from "@/lib/search";

type Family = "condition" | "price" | "language" | "city" | "store";
type Option = { value: string; label: ReactNode; text: string; count?: number };
type Props = { address: SearchAddress; facets: SearchFacets | null };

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
  const languageLabel = (code: string) => {
    if (t.has(`languages.${code}`)) return t(`languages.${code}`);
    const name = new Intl.DisplayNames(["fr"], { type: "language" }).of(code) ?? code;
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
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
        label:
          value === "ACCEPTABLE" ? (
            <>
              {conditionText(value)} <span className="text-xs text-muted">{t("acceptableHint")}</span>
            </>
          ) : (
            conditionText(value)
          ),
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

/**
 * The filters of a computer (decision of 01/12/2026: the human rejected one dropdown per
 * family): a sticky column beside the results, every family open — État, Prix, Langue, Ville,
 * Boutique — each choice with what it would leave (the other filters applied). A choice applies
 * at once (a new address: reload, back and share keep it); « Tout effacer » heads the column
 * when anything is set. A flat panel of the page, edged by rules: it does not float, no glass.
 */
export function SearchFilterColumn({ address, facets }: Props) {
  const t = useTranslations("search.filters");
  const tSearch = useTranslations("search");
  const router = useRouter();
  const options = useFilterOptions(facets);
  const go = (next: SearchAddress) => router.push(searchAddressHref(next), { scroll: false });
  const range = facets?.price ?? null;
  return (
    // Held under the nav, a screen tall, its families in their own scroll: scrolling the page
    // never moves it, and scrolling it never moves the page (`overscroll-contain`).
    <aside
      aria-label={t("title")}
      data-slot="search-filter-column"
      className="sticky top-[70px] hidden h-[calc(100svh-70px)] flex-col overflow-hidden border-r border-line desktop:flex"
    >
      <div className="flex min-h-9 shrink-0 items-baseline justify-between gap-3 pt-10 pr-7 pb-1">
        <h2 className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">{t("title")}</h2>
        {activeFilterCount(address) > 0 ? (
          <button type="button" onClick={() => go(clearFilters(address))} className={cn("text-[13px] text-ink-2 underline underline-offset-4 hover:text-ink", focusRing)}>
            {t("clearAll")}
          </button>
        ) : null}
      </div>
      {/* `-ml-2 pl-2`: room for the rows' hover and focus rings, which the scroll would clip. */}
      <div data-slot="search-filter-scroll" className="-ml-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-7 pb-8 pl-2">
        <div className="divide-y divide-line">
          <Choices
            label={options.familyLabels.condition}
            variant="rows"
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
                variant="rows"
                options={list}
                selected={address[family] === null ? [] : [address[family]!]}
                // A single value per family (the API's): ticking another replaces it, ticking it again clears it.
                onChange={(values) => go({ ...address, [family]: values.find((v) => v !== address[family]) ?? null })}
                onClear={() => go(clearFamily(address, family))}
              />
            ) : null;
          })}
        </div>
        <p className="border-t border-line pt-4 text-xs text-muted">{tSearch("inStockOnly")}</p>
      </div>
    </aside>
  );
}

/**
 * The filters in force, above the results, each a chip whose ✕ removes it alone. Nothing set,
 * nothing shown.
 */
export function ActiveFilterChips({ address, facets }: Props) {
  const t = useTranslations("search.filters");
  const router = useRouter();
  const options = useFilterOptions(facets);
  const chips: Array<{ key: string; label: string; next: SearchAddress }> = [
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
                ? t("priceBetween", { min: xafDigits(address.priceMin), max: xafDigits(address.priceMax) })
                : address.priceMin !== null
                  ? t("priceFrom", { min: xafDigits(address.priceMin) })
                  : t("priceUpTo", { max: xafDigits(address.priceMax!) }),
            next: clearFamily(address, "price"),
          },
        ]
      : []),
    ...(address.language ? [{ key: "language", label: options.languageLabel(address.language), next: clearFamily(address, "language") }] : []),
    ...(address.city ? [{ key: "city", label: options.cityLabel(address.city), next: clearFamily(address, "city") }] : []),
    ...(address.store ? [{ key: "store", label: options.storeName(address.store), next: clearFamily(address, "store") }] : []),
  ];
  if (chips.length === 0) return null;
  return (
    <ul aria-label={t("active")} className="mt-3 flex flex-wrap gap-2">
      {chips.map(({ key, label, next }) => (
        <li key={key}>
          <button
            type="button"
            aria-label={t("remove", { label })}
            onClick={() => router.push(searchAddressHref(next), { scroll: false })}
            className={cn("inline-flex h-9 items-center gap-2 rounded-full bg-surface pr-2.5 pl-3.5 text-[13px] font-medium text-ink shadow-line-strong hover:shadow-line", focusRing)}
          >
            {label}
            <Cross />
          </button>
        </li>
      ))}
    </ul>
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
        <button type="button" className={cn("hidden h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-ink-2 hover:text-ink desktop:inline-flex", focusRing)}>
          {t("sortLabel", { sort: t(`sorts.${address.sort}`) })}
          <Chevron />
        </button>
      </PopoverTrigger>
      {/* The popover's own fill outranks the glass utility, so its box stays bare and the glass is the panel inside. */}
      <PopoverContent align="end" sideOffset={8} className="w-[240px] gap-0 bg-transparent p-0 shadow-none ring-0">
        <div data-slot="sort-panel" className="rounded-dialog p-3 glass-panel">
          <Choices
          label={t("sort")}
          variant="rows"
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
 * The filters of a phone (boards Recherche-mobile, Recherche-filtres-mobile): the floating glass
 * bar under the thumb — the query (it opens the search drawer) and « Filtres » with the number
 * of active filters — which opens every family, and the order, in the one Overlay (a bottom
 * drawer here, the same dialog on a computer). Choices are staged: each count, and « Voir N
 * exemplaires », says what they would leave before they are applied (`useFilterPreview`).
 */
export function SearchFilterDrawer({ address, total, facets }: Props & { total: number }) {
  const t = useTranslations("search.filters");
  const tNav = useTranslations("nav");
  const router = useRouter();
  const [staged, setStaged] = useState(address);
  const [open, setOpen] = useState(false);
  const preview = useFilterPreview(staged, address, { total, facets }, open);
  // The staged filters' counts once known; until then the page's own.
  const options = useFilterOptions(preview.facets ?? facets);
  const range = preview.facets?.price ?? facets?.price ?? null;
  const active = activeFilterCount(address);
  const showOpen = (next: boolean) => {
    setStaged(address);
    setOpen(next);
  };
  const showLabel = preview.total !== null ? t("show", { count: preview.total }) : preview.failed ? t("countFailed") : t("counting");
  const single = (family: "language" | "city" | "store", list: Option[]) =>
    list.length ? (
      <Choices
        label={options.familyLabels[family]}
        variant="pills"
        options={[{ value: "", label: t("any"), text: t("any") }, ...list]}
        selected={[staged[family] ?? ""]}
        onChange={(values) => setStaged({ ...staged, [family]: values.at(-1) || null })}
      />
    ) : null;

  return (
    <>
      <div
        data-slot="search-results-bar"
        className="fixed inset-x-4 bottom-[calc(96px+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-[420px] gap-2 rounded-dialog p-1.5 glass-panel desktop:hidden"
      >
        <SearchDrawerTrigger
          label={tNav("searchField")}
          className={cn("flex h-12 min-w-0 flex-1 items-center gap-2 rounded-button bg-surface px-3.5 text-[15px] text-muted no-underline shadow-line", focusRing)}
        >
          <SearchIcon size={18} className="shrink-0" />
          <b className="min-w-0 truncate font-medium text-ink">{address.q ?? t("open")}</b>
        </SearchDrawerTrigger>
        <button
          type="button"
          aria-label={t("openLabel", { count: active })}
          aria-haspopup="dialog"
          onClick={() => showOpen(true)}
          className={cn("relative grid size-12 shrink-0 place-items-center rounded-button bg-ink text-paper", focusRing)}
        >
          <FilterIcon />
          {active > 0 ? (
            <i
              aria-hidden="true"
              data-slot="search-filter-count"
              className="absolute -top-1 -right-1 h-[18px] min-w-[18px] rounded-full bg-accent px-1 text-center text-[10.5px] leading-[18px] font-semibold text-paper not-italic"
            >
              {active}
            </i>
          ) : null}
        </button>
      </div>

      <Overlay
        open={open}
        onOpenChange={showOpen}
        title={t("title")}
        closeLabel={t("close")}
        footer={
          <Button
            variant="ink"
            className="h-12 rounded-button px-5"
            aria-live="polite"
            onClick={() => {
              setOpen(false);
              router.push(searchAddressHref(staged));
            }}
          >
            {showLabel}
          </Button>
        }
      >
        <div className="-mt-2 flex justify-end">
          <Button variant="ghost" className="h-9 rounded-full px-3 text-[13px]" onClick={() => setStaged(clearFilters(staged))}>
            {t("clearAll")}
          </Button>
        </div>
        <Choices
          label={options.familyLabels.condition}
          variant="pills"
          multiple
          options={options.conditions}
          selected={staged.conditions}
          onChange={(values) => setStaged({ ...staged, conditions: SEARCH_FILTERS.conditions.filter((c) => values.includes(c)) })}
        />
        {range && range.min < range.max ? (
          <fieldset className="mt-5">
            <legend className={legendClass}>
              {t("priceRange", { min: xafDigits(staged.priceMin ?? range.min), max: xafDigits(staged.priceMax ?? range.max) })}
            </legend>
            <Slider
              className="mt-4 mb-2"
              min={range.min}
              max={range.max}
              step={PRICE_STEP}
              value={[staged.priceMin ?? range.min, staged.priceMax ?? range.max]}
              onValueChange={([min = range.min, max = range.max]) =>
                setStaged({ ...staged, priceMin: min <= range.min ? null : min, priceMax: max >= range.max ? null : max })
              }
              thumbLabels={[t("priceMin"), t("priceMax")]}
            />
          </fieldset>
        ) : null}
        {single("language", options.languages)}
        {single("city", options.cities)}
        {single("store", options.stores)}
        <Choices
          label={t("sort")}
          variant="pills"
          options={options.sorts}
          selected={[staged.sort]}
          onChange={(values) => setStaged({ ...staged, sort: (values.at(-1) as SearchSort | undefined) ?? "relevance" })}
        />
      </Overlay>
    </>
  );
}

const legendClass = "text-xs font-semibold tracking-[0.06em] text-muted uppercase";

/**
 * The column's price: two fields (minimum, maximum) and the slider between the results' lowest
 * and highest prices. Applied when a field is left or confirmed (Enter), or when the slider is let
 * go; a bound at the range's edge is no bound, and a minimum above the maximum swaps them.
 */
function PriceRange({
  address,
  range,
  onApply,
  onClear,
}: {
  address: SearchAddress;
  range: { min: number; max: number };
  onApply: (min: number | null, max: number | null) => void;
  onClear: () => void;
}) {
  const t = useTranslations("search.filters");
  const [value, setValue] = useState<[number, number]>([address.priceMin ?? range.min, address.priceMax ?? range.max]);
  const [fields, setFields] = useState([String(value[0]), String(value[1])]);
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
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted">
      {label}
      <span className="flex h-10 items-center gap-1 rounded-field border border-line-strong bg-surface px-3 text-sm text-ink focus-within:ring-2 focus-within:ring-accent">
        <input
          inputMode="numeric"
          value={fields[index]}
          onChange={(event) => setFields(index === 0 ? [event.target.value, fields[1]!] : [fields[0]!, event.target.value])}
          onBlur={fromFields}
          onKeyDown={(event) => {
            if (event.key === "Enter") fromFields();
          }}
          className="w-full min-w-0 bg-transparent tabular-nums outline-none"
        />
        <span aria-hidden="true" className="text-muted">
          F
        </span>
      </span>
    </label>
  );
  return (
    <fieldset className="py-5">
      <FamilyHead label={t("price")} onClear={address.priceMin !== null || address.priceMax !== null ? onClear : undefined} />
      <Slider
        className="clear-both mt-2 mb-4"
        min={range.min}
        max={range.max}
        step={PRICE_STEP}
        value={value}
        onValueChange={([a = range.min, b = range.max]) => {
          setValue([a, b]);
          setFields([String(a), String(b)]);
        }}
        onValueCommit={([a = range.min, b = range.max]) => apply([a, b])}
        thumbLabels={[t("priceMin"), t("priceMax")]}
      />
      <div className="flex gap-2.5">
        {field(0, t("priceMin"))}
        {field(1, t("priceMax"))}
      </div>
    </fieldset>
  );
}

/**
 * One family's choices, each with what it would leave (`count`). `rows` (a computer's column):
 * a box and the label, the count at the end; past SHORT_LIST choices, « Voir plus » shows the
 * rest in place (a chosen one always shows). `pills` (the phone's drawer): toggle buttons that
 * wrap. `multiple`: boxes, any number; otherwise one choice (ticking it again clears it). A
 * choice that would leave nothing stays listed, disabled with its 0, unless it is the chosen one.
 */
function Choices({
  label,
  options,
  selected,
  onChange,
  multiple = false,
  variant,
  onClear,
}: {
  label: string;
  options: Option[];
  selected: string[];
  onChange: (values: string[]) => void;
  multiple?: boolean;
  variant: "rows" | "pills";
  /** The column's « Effacer » for this family, shown while one of its choices is set. */
  onClear?: () => void;
}) {
  const t = useTranslations("search.filters");
  const [expanded, setExpanded] = useState(false);
  const long = variant === "rows" && options.length > SHORT_LIST;
  const shown = long && !expanded ? options.filter((option, index) => index < SHORT_LIST || selected.includes(option.value)) : options;
  const toggle = (value: string) => {
    if (selected.includes(value)) onChange(selected.filter((v) => v !== value));
    else onChange(multiple ? [...selected, value] : [value]);
  };
  return (
    <fieldset className={cn(variant === "pills" ? "mt-5 first:mt-0" : "py-5")}>
      {variant === "rows" ? (
        <FamilyHead label={label} onClear={selected.length ? onClear : undefined} />
      ) : (
        <legend className={legendClass}>{label}</legend>
      )}
      <div className={cn(variant === "pills" ? "mt-2.5 grid grid-cols-2 gap-1.5 min-[360px]:grid-cols-3" : "clear-both flex flex-col")}>
        {shown.map(({ value, label: name, count }) => {
          const on = selected.includes(value);
          const disabled = count === 0 && !on;
          return (
            <button
              key={value}
              type="button"
              role={multiple ? "checkbox" : "radio"}
              aria-checked={on}
              disabled={disabled}
              data-value={value}
              onClick={() => (variant === "pills" && !multiple ? onChange([value]) : toggle(value))}
              className={cn(
                focusRing,
                "disabled:cursor-not-allowed disabled:text-muted",
                variant === "rows"
                  ? "-mx-2 flex items-center gap-3 rounded-field px-2 py-2 text-left text-sm hover:bg-mist"
                  : cn(
                      "flex min-h-11 items-center justify-center gap-1.5 rounded-field px-2 text-[13.5px] font-medium",
                      on ? "bg-ink text-paper" : "bg-surface text-ink-2 shadow-line-strong",
                    ),
              )}
            >
              {variant === "rows" ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    // A box for any number of choices, a round mark for one.
                    "inline-flex size-5 shrink-0 items-center justify-center",
                    multiple ? "rounded-check" : "rounded-full",
                    on ? "bg-ink text-paper" : "shadow-line-strong",
                  )}
                >
                  {on ? <Check /> : null}
                </span>
              ) : null}
              <span className={cn(variant === "rows" && "min-w-0 flex-1")}>{name}</span>
              {count === undefined ? null : (
                <span className={cn("font-mono text-xs tabular-nums", on && variant === "pills" ? "text-paper" : "text-muted")}>{count}</span>
              )}
            </button>
          );
        })}
      </div>
      {long ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className={cn("mt-1.5 text-[13px] text-ink-2 underline underline-offset-4 hover:text-ink", focusRing)}
        >
          {expanded ? t("showLess") : t("showMore", { count: options.length - SHORT_LIST })}
        </button>
      ) : null}
    </fieldset>
  );
}

/**
 * A family's name in the column (the fieldset's legend, floated so it can share its line) and,
 * while the family is set, its « Effacer ».
 */
function FamilyHead({ label, onClear }: { label: string; onClear: (() => void) | undefined }) {
  const t = useTranslations("search.filters");
  return (
    <>
      <legend className={cn(legendClass, "float-left mb-2 tracking-[0.12em]")}>{label}</legend>
      {onClear ? (
        <button
          type="button"
          aria-label={t("clearFamily", { family: label })}
          onClick={onClear}
          className={cn("float-right text-xs text-ink-2 underline underline-offset-4 hover:text-ink", focusRing)}
        >
          {t("clear")}
        </button>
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

function FilterIcon() {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}
