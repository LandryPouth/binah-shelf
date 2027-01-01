import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LocalizedDto } from '../translation/public/index.js';
import { BookCondition, BookFormat, City, DeliveryDelay, Rayon } from '../generated/prisma/enums.js';
import { EditionLabelDto } from './edition-label.dto.js';
import { BookCardDto } from './search.dto.js';
import { CopyStoreDto } from './store-summary.dto.js';
import { BookTitleAliasDto } from './title-aliases/title-alias.dto.js';

/** The rail « Du même rayon »: at most this many books. */
export const SAME_RAYON_MAX = 8;

/** One delivery zone of the copy's shop, as a reader may know it (story 07-03); the shop delivers itself (story 07-08). */
export class HandoverZoneDto {
  @ApiProperty({ description: 'Its place in the shop’s list' }) position: number;
  @ApiProperty({ type: [String], example: ['Bastos', 'Nlongkak'], description: 'Empty when the zone is the rest of its city' }) districts: string[];
  @ApiProperty() restOfCity: boolean;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ enum: DeliveryDelay, enumName: 'DeliveryDelay' }) delay: DeliveryDelay;
  @ApiProperty({ example: 1000, description: 'Whole CFA francs' }) feeXaf: number;
}

/** One named district and its price (story 07-08): « Bastos · Demain · 1 000 F ». */
export class DistrictPriceDto {
  @ApiProperty({ example: 'Bastos', description: 'In the seller’s words' }) district: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ enum: DeliveryDelay, enumName: 'DeliveryDelay' }) delay: DeliveryDelay;
  @ApiProperty({ example: 1000, description: 'Whole CFA francs' }) feeXaf: number;
}

/** Every other district of a city (« Autres quartiers de Yaoundé · 2 000 F »). */
export class RestPriceDto {
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ enum: DeliveryDelay, enumName: 'DeliveryDelay' }) delay: DeliveryDelay;
  @ApiProperty({ example: 2000, description: 'Whole CFA francs' }) feeXaf: number;
}

/** A shop's delivery prices by district (story 07-08), read from its zones: a district is in one zone only. */
export class DistrictGridDto {
  @ApiProperty({ type: [DistrictPriceDto], description: 'Every named district, sorted by name (accents and case ignored)' }) districts: DistrictPriceDto[];
  @ApiProperty({ type: [RestPriceDto], description: 'The price of every district of a city no zone names; empty: the shop delivers to its named districts only' })
  rests: RestPriceDto[];
}

/** How the copy's shop hands it over (story 07-03): « Livraison dès 1 000 F · Retrait gratuit ». */
export class OfferHandoverDto {
  @ApiProperty({ type: Number, nullable: true, example: 1000, description: 'The shop’s cheapest delivery fee; null: no zone, pickup only' }) deliveryFromXaf: number | null;
  @ApiProperty({ description: 'Pickup in the shop: always offered' }) pickup: boolean;
  @ApiProperty({ type: [HandoverZoneDto], description: 'The shop’s zones, in its order' }) zones: HandoverZoneDto[];
  @ApiProperty({ type: DistrictGridDto, description: 'The drawer « Recevoir le livre »: the price of each district (story 07-08)' }) grid: DistrictGridDto;
  @ApiProperty({ type: String, nullable: true, description: 'Where to collect (the shop’s public address)' }) pickupAddress: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'en face de la pharmacie, à l’étage' }) pickupNote: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'date', example: '2026-12-26', description: 'Orders paused today, up to and including this date; null: open' })
  pausedUntil: string | null;
}

/** One shop's copy in stock of the book, as a row of « Où l'acheter » (story 04-09). */
export class OfferDto {
  @ApiProperty({ format: 'uuid', description: 'The copy; `/books/{slug}?listing={listingId}` marks its row' }) listingId: string;
  @ApiProperty({ type: CopyStoreDto }) store: CopyStoreDto;
  @ApiProperty({ description: 'Price in whole CFA francs (XAF)', example: 7500 }) priceXaf: number;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' }) condition: BookCondition;
  @ApiProperty({ example: 3, minimum: 1, description: 'Available at this shop: on hand minus the copies a checkout holds (story 05-02); 1 reads « Dernier exemplaire »' }) quantity: number;
  @ApiProperty({
    type: [String],
    description: "The copy's pictures in order: its photos (story 04-03), the first its main one, then its edition's cover when its seller kept it (story 15-01), each under the rules of `SearchItemDto.photoUrl`; empty: the web draws a cover",
  })
  photos: string[];
  @ApiProperty({
    description: "Whether the last of `photos` is the edition's cover its seller kept (story 15-01, review P2-4), not a photo of the copy: the web names it « Couverture de « titre » »",
  })
  coverIncluded: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description: "« Table des matières » (story 11-05): the copy's photo of its table of contents, under the rules of `SearchItemDto.photoUrl`, never in `photos`; the page shows it last. null: none",
  })
  tableOfContentsUrl: string | null;
  @ApiProperty({
    type: LocalizedDto,
    nullable: true,
    description:
      "The shop's own words on the copy (« Défauts à signaler »), plain text (line breaks kept), never HTML; in the reader's language when translated (story 12-04: `Accept-Language` fr or en), the original always in `original`. null: no description",
  })
  description: LocalizedDto | null;
  @ApiProperty({ type: OfferHandoverDto }) handover: OfferHandoverDto;
  @ApiProperty({ type: String, nullable: true, example: 'fr', description: "The language (ISO 639-1) of the copy's printing (story 15-11); null: not given" })
  language: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'Houseboy', description: "The title of the copy's printing when it is the book's other title (story 15-12); null: the page's title" })
  title: string | null;
  @ApiPropertyOptional({
    type: EditionLabelDto,
    description: "Only when the offers are of more than one edition: this copy's edition, to label it",
  })
  edition?: EditionLabelDto;
}

/** Where the cover the page shows comes from (story 15-01): « Couverture : Open Library ». */
export class CoverCreditDto {
  @ApiProperty({ format: 'uuid', description: 'The edition whose cover it is: the admin removes it with `DELETE /v1/admin/editions/{editionId}/cover`' }) editionId: string;
  @ApiProperty({ example: 'https://openlibrary.org/isbn/9782266261548', description: 'The edition on openlibrary.org' }) openLibraryUrl: string;
}

/** The page's canonical address per interface language (story 15-11): the printing in that language, else the oldest. */
export class BookAddressesDto {
  @ApiProperty({ example: 'deep-work-newport-fr', description: 'The slug of the canonical address of the French page' }) fr: string;
  @ApiProperty({ example: 'deep-work-newport-en', description: 'The slug of the canonical address of the English page' }) en: string;
}

/**
 * The book page (story 04-09, rule P5 rewritten; story 15-11: one page per book, whichever of its
 * printings the address names): the work, the details of its edition (`isbn`, `publisher`,
 * `publishedYear`, `format`, `pages`: the one edition of every offer; with no offer, the work's
 * only edition; all null when the offers are of several, each then labelled), and every offer in
 * stock of the book, every printing and shop, cheapest first. `slug`, `title`, `author` and
 * `summary` are of the printing in the page's language (`Accept-Language`), else the oldest.
 */
/** A title of the book in another language (story 15-03). */
export class BookPageTitleDto extends BookTitleAliasDto {
  @ApiProperty({ description: 'Trusted fully by the search (an open source, a catalogue match, or two shops): the JSON-LD names it' }) fullWeight: boolean;
  @ApiProperty({ description: 'The other title of the book itself (story 15-12): removing it makes it a book of its own again' }) separates: boolean;
}

export class BookPageDto {
  @ApiProperty({ example: 'les-impatientes' }) slug: string;
  @ApiProperty({ description: 'The owner may join its title with another (story 15-16): a printing of the title at `slug` is in French or English and its author names somebody' }) joinable: boolean;
  @ApiProperty({ example: 'Les Impatientes' }) title: string;
  @ApiProperty({ example: 'Djaïli Amadou Amal' }) author: string;
  @ApiProperty({ type: String, nullable: true, description: "The edition's ISBN-13, 13 digits", example: '9782708701231' }) isbn: string | null;
  @ApiProperty({ enum: Rayon, enumName: 'Rayon', nullable: true, description: 'null: not given (story 04-07): no tag, no « Du même rayon »' }) rayon: Rayon | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'ISO 639-1, the language of every offer (with none, of the printing shown); null: they differ, or it is not given: no tag',
    example: 'fr',
  })
  language: string | null;
  @ApiProperty({ type: BookAddressesDto, description: 'The canonical address per interface language: it moves only when a printing in that language appears or is deleted, never with the stock' })
  addresses: BookAddressesDto;
  @ApiProperty({ type: String, nullable: true, example: 'Emmanuelle Collas' }) publisher: string | null;
  @ApiProperty({ type: Number, nullable: true, example: 2020 }) publishedYear: number | null;
  @ApiProperty({ enum: BookFormat, enumName: 'BookFormat', nullable: true }) format: BookFormat | null;
  @ApiProperty({ type: Number, nullable: true, example: 240 }) pages: number | null;
  @ApiProperty({ type: LocalizedDto, nullable: true, description: "The work's summary, in the reader's language when translated (story 12-06); null when it has none" })
  summary: LocalizedDto | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The header picture and Open Graph image (story 15-01, the card rule): the edition cover of the cheapest offer whose edition has one, else the cheapest offer\'s main photo, under the rules of `SearchItemDto.photoUrl`; null: the web draws a cover',
  })
  picture: string | null;
  @ApiProperty({ type: CoverCreditDto, nullable: true, description: '`picture` is an edition cover: its credit, shown under it; null otherwise' })
  coverCredit: CoverCreditDto | null;
  @ApiProperty({
    type: [OfferDto],
    description: 'Every public copy in stock of the book (published, available stock above 0, i.e. on hand minus the copies a checkout holds, approved shop), every edition and shop, cheapest first then the oldest; not paged. Empty: no shop has it in stock',
  })
  offers: OfferDto[];
  @ApiProperty({ example: 3, description: 'How many shops have an offer' }) shopsCount: number;
  @ApiProperty({ type: Number, nullable: true, example: 2500, description: "The cheapest offer's price; null with none" }) minPriceXaf: number | null;
  @ApiProperty({ type: Number, nullable: true, example: 7500, description: "The dearest offer's price (story 16-01: the header's range); null with none" }) maxPriceXaf: number | null;
  @ApiProperty({
    type: [BookCardDto],
    maxItems: SAME_RAYON_MAX,
    description: `Other books of the same rayon in stock, as cards (story 04-10: each book once, counted over all its copies in stock), the newest copy first; at most ${SAME_RAYON_MAX}`,
  })
  sameRayon: BookCardDto[];
  @ApiProperty({
    type: [BookPageTitleDto],
    description: '« Paru en anglais sous le titre … » (story 15-03): the book\'s live titles in other languages, with the linked book\'s page while it is on sale; never machine-translated',
  })
  otherTitles: BookPageTitleDto[];
}
