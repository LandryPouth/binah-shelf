import type { JwtClaims } from '@nestjs/authentication';

export type UserRole = 'READER' | 'SELLER' | 'ADMIN';

/** The signed-in user as every route sees it: `@CurrentUser() user: SessionUser`. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  emailVerified: boolean;
  /** The account's language (story 12-01); null until chosen or first signed in. */
  locale: 'fr' | 'en' | null;
  /** Whether the current terms were accepted (story 13-03); false only on the routes open before. */
  termsAccepted: boolean;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: SessionUser;
    session: JwtClaims;
  }
}
