"use client";

import { useEffect, useRef, type ReactNode } from "react";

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
 * The token of an emailed link leaves the address bar once the page has read it: it
 * would otherwise stay in the history and on a shared screen. The page keeps it in memory.
 */
export function useDropTokenFromAddress() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("token")) return;
    url.searchParams.delete("token");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);
}
