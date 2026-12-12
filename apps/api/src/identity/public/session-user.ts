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
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: SessionUser;
    session: JwtClaims;
  }
}
