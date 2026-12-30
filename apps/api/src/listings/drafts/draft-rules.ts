import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { invalidFields, type InvalidField } from '../../common/errors/validation.js';
import type { BookCondition, Rayon } from '../../generated/prisma/enums.js';
import { PHOTOS_MAX } from '../listing-rules.js';
import { CreateListingDto } from '../seller-listings.dto.js';
import { type CoverCount, overPicturesCap, pictureCount } from '../listing-photos.js';

/** « Le livre » as typed in the studio (story 15-06): the create body's book, every field optional. */
export type DraftBook = {
  title?: string | null;
  author?: string | null;
  publisher?: string | null;
  publishedYear?: number | null;
  /** The year as typed when it is no number: kept so the seller finds it again, and named as an error. */
  publishedYearText?: string | null;
  isbn?: string | null;
  language?: string | null;
  rayon?: Rayon | null;
  pages?: number | null;
  pagesText?: string | null;
};

/** The copy as typed: the create body's copy, every field optional. The quantity is read only for a new copy. */
export type DraftCopy = {
  condition?: BookCondition | null;
  priceXaf?: number | null;
  /** The price as typed when it is no number (« deux mille »): kept, and named as an error. */
  priceText?: string | null;
  description?: string | null;
  sellerRef?: string | null;
  quantity?: number | null;
};

/** What a draft holds, as `ListingDraft` stores it. */
export type DraftContent = {
  book: DraftBook;
  fromEditionId: string | null;
  copy: DraftCopy;
  /** The copy's photos in order, its table of contents left out. */
  photoUploadIds: string[];
  mainUploadId: string | null;
  /** « Table des matières (si possible) » (story 11-05): one more picture, never the photo a public copy needs. */
  tableOfContentsUploadId: string | null;
  useEditionCover: boolean;
  otherTitle: { title?: string | null; language?: string | null } | null;
};

export const EMPTY_DRAFT: DraftContent = {
  book: {},
  fromEditionId: null,
  copy: {},
  photoUploadIds: [],
  mainUploadId: null,
  tableOfContentsUploadId: null,
  useEditionCover: false,
  otherTitle: null,
};

/**
 * What a draft still lacks before « Publier », in this order (the studio's steps). One list for the
 * save's answer, « À compléter » and the publish refusal; the web says each code (`studio.missing.*`).
 * `CONTACT_IN_TEXT`: a field holds a contact detail (14-02). `INVALID_FIELDS`: a field is out of its
 * bounds (a 300-character title…), each named in the draft's `errors`. The description is optional
 * whatever the condition (owner, story 04-07), so no code asks for it.
 */
export const MISSING_CODES = ['TITLE', 'AUTHOR', 'CONDITION', 'PRICE', 'PICTURES', 'CONTACT_IN_TEXT', 'INVALID_FIELDS'] as const;
export type MissingCode = (typeof MISSING_CODES)[number];

const CONTACT_RULE = /^TEXT_CONTAINS_/;

/** A text typed: trimmed, or undefined when blank. */
const text = (value: string | null | undefined) => (typeof value === 'string' && value.trim() ? value : undefined);
/** A value typed, or undefined for none (null and blank are none). */
const given = <T>(value: T | null | undefined) => (value === null || value === undefined ? undefined : typeof value === 'string' ? text(value) : value);

/** A number's typed text (`priceText`…) is the draft's only: never part of the create body. */
const TYPED_TEXT = new Set(['priceText', 'publishedYearText', 'pagesText']);

function defined<T extends object>(object: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(object)
      .filter(([key]) => !TYPED_TEXT.has(key))
      .map(([key, value]) => [key, given(value)])
      .filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

/**
 * The create body the draft would send, without the fields it does not have yet: what « Publier »
 * validates, and what each save checks field by field.
 */
export function createBodyOf(draft: DraftContent): Record<string, unknown> {
  const otherTitle = draft.otherTitle && text(draft.otherTitle.title) ? defined(draft.otherTitle) : undefined;
  return {
    ...defined(draft.copy),
    book: defined(draft.book),
    ...(draft.fromEditionId && { fromEditionId: draft.fromEditionId }),
    ...(otherTitle && { otherTitle }),
    photoUploadIds: draft.photoUploadIds,
    ...(draft.mainUploadId && { mainUploadId: draft.mainUploadId }),
    ...(draft.tableOfContentsUploadId && { tableOfContentsUploadId: draft.tableOfContentsUploadId }),
    useEditionCover: draft.useEditionCover,
    publish: true,
  };
}

/**
 * Each field the draft holds checked against its own shape, with the create's rules (length, bounds,
 * plain text): a field that fails stays in the draft and is named here, as a 400 would name it
 * (`book.title`, `priceXaf`…, with its rules and limits). A field not typed yet is not an error: it
 * is missing (`missingFor`).
 */
export function draftFieldErrors(draft: DraftContent): InvalidField[] {
  const body = plainToInstance(CreateListingDto, createBodyOf(draft));
  const errors = invalidFields(validateSync(body, { skipMissingProperties: true, validationError: { target: true, value: false } }));
  // A number typed in letters: no number to check, its text kept and named as a 400 would name it.
  const letters: Array<[string, string | null | undefined, unknown]> = [
    ['priceXaf', draft.copy.priceText, draft.copy.priceXaf],
    ['book.publishedYear', draft.book.publishedYearText, draft.book.publishedYear],
    ['book.pages', draft.book.pagesText, draft.book.pages],
  ];
  for (const [field, typed, value] of letters) {
    if (text(typed) && (value === null || value === undefined)) errors.push({ field, rules: ['isInt'] });
  }
  return errors;
}

/** The pictures the draft counts toward the 6: its photos, its table of contents (11-05), its kept cover. */
function draftPictures(draft: DraftContent, cover: CoverCount): number {
  const pictures = pictureCount(draft.photoUploadIds.length, draft.useEditionCover ? cover : 'NONE');
  return pictures + (draft.tableOfContentsUploadId ? 1 : 0);
}

/**
 * `missingFor`'s `before`, looked up only past `PHOTOS_MAX`: at or under it nothing is refused,
 * whatever the copy counted.
 */
export async function picturesBefore(draft: DraftContent, cover: CoverCount, lookUp: () => Promise<number>): Promise<number> {
  return draftPictures(draft, cover) > PHOTOS_MAX ? lookUp() : 0;
}

/**
 * The codes the draft still lacks, `errors` its `draftFieldErrors`; `cover`: where its kept edition
 * cover stands (15-08, `CoverCount`): toward the 6 whatever its state, toward the 1 only FOUND, as
 * `checkPictures` counts it at publish (review round 2 P3). `before`: the pictures of the copy the
 * draft changes (0: a new copy), so a copy already past 6 lacks nothing while its count does not grow.
 */
export function missingFor(draft: DraftContent, errors: readonly InvalidField[], cover: CoverCount, before = 0): MissingCode[] {
  const counted = draft.useEditionCover ? cover : 'NONE';
  const photos = draft.photoUploadIds.length;
  const contact = errors.some((error) => error.rules.some((rule) => CONTACT_RULE.test(rule)));
  const invalid = errors.some((error) => error.rules.some((rule) => !CONTACT_RULE.test(rule)));
  const lacks: Record<MissingCode, boolean> = {
    TITLE: !text(draft.book.title),
    AUTHOR: !text(draft.book.author),
    CONDITION: !draft.copy.condition,
    PRICE: (draft.copy.priceXaf === null || draft.copy.priceXaf === undefined) && !text(draft.copy.priceText),
    PICTURES: photos + (counted === 'FOUND' ? 1 : 0) === 0 || overPicturesCap(draftPictures(draft, cover), before),
    CONTACT_IN_TEXT: contact,
    INVALID_FIELDS: invalid,
  };
  return MISSING_CODES.filter((code) => lacks[code]);
}
