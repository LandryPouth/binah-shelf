import type { ReactNode } from "react";

/**
 * The frame of the pages a link from an email opens (story 02-04), in the look of the
 * Connexion boards' sheet: a serif title with its italic second line, then the body,
 * in a narrow column.
 */
export function AccountEmailFrame({ title, titleEm, children }: { title: string; titleEm: string; children: ReactNode }) {
  return (
    <section className="mx-auto w-full max-w-[440px] pt-4 desktop:pt-10" data-slot="account-email">
      <h1 className="font-serif text-[34px] leading-[1.02] font-normal tracking-[-0.01em] text-balance text-ink desktop:text-[38px]">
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
