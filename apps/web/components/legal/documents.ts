/** The four legal pages (story 13-03), as their address names them: `/legal/terms`… */
export const LEGAL_DOCUMENTS = ["terms", "privacy", "notice", "cookies"] as const;
export type LegalDocument = (typeof LEGAL_DOCUMENTS)[number];

export const isLegalDocument = (value: string): value is LegalDocument => (LEGAL_DOCUMENTS as readonly string[]).includes(value);
