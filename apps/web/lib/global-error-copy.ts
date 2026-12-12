/**
 * The words of `app/global-error.tsx`. That page replaces the root layout when the layout
 * itself fails, so next-intl and its messages are not there: the two languages live here,
 * and the language comes from the address (`/en/…` is English, anything else French).
 */
export const GLOBAL_ERROR_COPY = {
  fr: {
    label: "Erreur",
    title: "Quelque chose s’est mal passé.",
    description: "La page n’a pas pu s’afficher. Rien n’a été validé pendant l’erreur. Réessayez dans un instant.",
    retry: "Réessayer",
    reference: "réf.",
  },
  en: {
    label: "Error",
    title: "Something went wrong.",
    description: "The page could not be shown. Nothing was confirmed during the error. Try again in a moment.",
    retry: "Try again",
    reference: "ref.",
  },
} as const;

export type GlobalErrorLocale = keyof typeof GLOBAL_ERROR_COPY;

export function globalErrorLocale(pathname: string): GlobalErrorLocale {
  return pathname === "/en" || pathname.startsWith("/en/") ? "en" : "fr";
}
