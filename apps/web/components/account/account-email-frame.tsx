"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

/** The title of the Connexion sheet: the boards' serif, 46 px at both widths. */
const titleClass = "font-serif text-[46px] leading-[0.98] font-normal tracking-[-0.012em] text-balance text-ink";

/**
 * The glass sheet of the Connexion boards, holding one page an emailed link opens
 * (story 02-04): the serif title with its italic second line, then the body. `focusTitle`
 * moves focus to the title when this state replaces another (a form gone once sent), so
 * the change is read out rather than focus falling to the page.
 */
export function AccountEmailFrame({
  title,
  titleEm,
  focusTitle = false,
  children,
}: {
  title: string;
  titleEm: string;
  focusTitle?: boolean;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle) heading.current?.focus();
  }, [focusTitle]);
  return (
    <section
      className="rounded-sheet bg-paper/82 px-[22px] pt-[26px] pb-7 shadow-glass backdrop-blur-[20px] backdrop-saturate-[1.6] desktop:p-[34px]"
      data-slot="account-email"
    >
      <h1 ref={heading} tabIndex={-1} className={`${titleClass} focus:outline-none`}>
        {title} <br />
        <em>{titleEm}</em>
      </h1>
      <div className="mt-6">{children}</div>
    </section>
  );
}

export const fieldClass = "h-12 rounded-field border-line bg-surface px-3.5 text-[15px] text-ink";
export const submitClass = "mt-7 h-12 w-full rounded-button text-[15px]";
export const linkClass = "text-accent-strong underline underline-offset-2";

/**
 * The token of the emailed link this page opened with. It leaves the address bar once
 * read (history, a shared screen) and the page keeps it in memory: rendered again for
 * the address without it (`router.refresh()`), the page gets an empty `token` and keeps
 * the one it read. Another link's token replaces it.
 *
 * The address is rewritten with a history state Next does not own (no `__NA`): Next then
 * takes the new address as its own, and its next refresh does not write the token back.
 */
export function useLinkToken(token: string): string {
  const [kept, setKept] = useState(token);
  if (token && token !== kept) setKept(token);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("token")) return;
    url.searchParams.delete("token");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [token]);
  return token || kept;
}
