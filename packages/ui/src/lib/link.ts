import type { AnchorHTMLAttributes, ComponentType, ReactNode } from "react";

/**
 * The link element the navigation components render. packages/ui does not know the
 * app's router: the app passes its own (`next/link`), and a plain `<a>` is used
 * otherwise (tests, stories).
 */
export type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children?: ReactNode };
export type LinkComponent = ComponentType<LinkProps> | "a";
