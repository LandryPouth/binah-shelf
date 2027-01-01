import { DIAL_SECONDS, dialCodeOf } from '../dial-code.js';

/**
 * The one reading of MMGate's answers (gap G8, `docs/plans/payment-mmgate.md` §4): HTTP is always
 * 200, the result is in the JSON, and its codes overlap from one route to the next (`ETAT 400` is
 * « corps invalide » on a collection while `ETATO 400` is « réussie » on a status; `ETAT 309` is a
 * bad token). So the route, the field (`ETAT` or `ETATO`) and `codeInterpretation` are read
 * together, `ETAT` through `Number()` (the doc warns it may come as a string). Nothing else in the
 * API reads a raw ETAT: `payments-writes.spec.ts` fails on any other file that does.
 */

/**
 * What an Orange collection in passive mode adds (story 08-02): the code to dial (null unless it is
 * safe to show, `dial-code.ts`), the amount MMGate says to type, and the seconds to do it in.
 */
export type OrangeAnswer = { code: string | null; amountXaf: number | null; validationSec: number };

/** The four v2 routes Binah calls (study §4.3). */
export type ProviderRoute = 'collect' | 'disburse' | 'status' | 'balance';

/** What an unknown answer keeps: never the body, which may hold a number or a name. */
export type UnknownAnswer = { route: ProviderRoute; etat: number | null; codeInterpretation: string | null };

/** What a payout's answer names that was not asked (story 08-14): the amount, the number, or both. */
export type Mismatch = 'amount' | 'recipient' | 'both';

export type ProviderAnswer =
  /**
   * Inserted (collection 200, payout 300), with its IDOPER: not paid yet, follow it. `unexpected`: an
   * IDOPER came under another code; it is followed all the same, and reported.
   * `orange`: the answer is an Orange one (story 08-02), whatever the collection was sent as.
   * `mismatch`: a payout's `MONT` or `BENO` is not what was asked (story 08-14); neither is kept.
   */
  | { kind: 'accepted'; idoper: string; unexpected?: UnknownAnswer; orange?: OrangeAnswer; mismatch?: Mismatch }
  /** Status 401 / 402: paying, or awaiting the payer's validation. */
  | { kind: 'pending' }
  /** Status 400: done. */
  | { kind: 'succeeded' }
  /**
   * Status 403: refused or cancelled on the phone. Final, nothing taken. `unnamed`: the answer names no
   * operation; a collection takes it all the same (story 08-01), a payout does not (story 08-14).
   */
  | { kind: 'cancelled'; unnamed?: true }
  /** A send failure (201 / 301) with no IDOPER: nothing was inserted, the phone was never asked. */
  | { kind: 'not_sent' }
  /**
   * 600: same number, amount and operator within ~10 min; nothing created (G3, 08-02). `unexpected`: it
   * named an IDOPER all the same, maybe another payer's: never followed, and reported.
   */
  | { kind: 'duplicate'; unexpected?: UnknownAnswer }
  /** 311: the modem lacks liquidity; nothing debited; `max` is one operation's capacity (G6, 08-06). */
  | { kind: 'modem_liquidity'; max: number | null }
  /** 305: the API user's ceiling. */
  | { kind: 'ceiling' }
  /** 307: our partner balance is short. */
  | { kind: 'balance' }
  /** A collection's identification (202–205), or an invalid number / unknown operator (310). */
  | { kind: 'bad_number' }
  /** A payout's identification (302–304, 306): the study does not say whose (ours, or the person paid). */
  | { kind: 'identification' }
  /** Token missing or wrong (308 / 309), or the balance read's partner problem (500 / 501): ours to fix. */
  | { kind: 'auth' }
  /** Status 404: no such operation. */
  | { kind: 'not_found' }
  /** A body MMGate refused (400 `V2_BODY_INVALID`, 900 zero amount, no IDOPER): our bug, nothing created. */
  | { kind: 'invalid' }
  /** The balance read: `SOLDE`, in francs (it may hold decimals). */
  | { kind: 'solde'; amount: number }
  /** Anything else: never read as success; alerts through Sentry. */
  | { kind: 'unknown'; raw: UnknownAnswer };

/** A code constant (`DOUBLON_OPERATION_PROBABLE`): anything else is not kept. */
const CONSTANT = /^[A-Z][A-Z0-9_]{0,63}$/;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** An amount: a finite number, or a string in decimal digits (`Number` alone also reads '0x190' and '4e2'). */
function amountOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  return typeof value === 'string' && /^\s*-?\d+(?:\.\d+)?\s*$/.test(value) ? Number(value) : null;
}

/** A result code: a whole number, or a string of decimal digits only; anything else is no code. */
function codeOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) ? value : null;
  return typeof value === 'string' && /^\s*\d{1,6}\s*$/.test(value) ? Number(value) : null;
}

function idoperOf(body: Record<string, unknown>): string | null {
  const raw = body.IDOPER;
  if (typeof raw === 'number') return Number.isSafeInteger(raw) ? String(raw) : null;
  if (typeof raw === 'string' && raw.trim() !== '') return raw.trim();
  return null;
}

/**
 * The answer of `route` for the JSON `body` MMGate returned. `asked`: the IDOPER a status read asked
 * about; an answer that names another operation, or says « réussie » naming none, is `unknown`.
 * `sent`: what a payout asked, to compare its answer with.
 */
export function normalise(route: ProviderRoute, body: unknown, asked?: string, sent?: { msisdn: string; amountXaf: number }): ProviderAnswer {
  if (!isRecord(body)) return unknown(route, null, null);
  const interpretation = typeof body.codeInterpretation === 'string' && CONSTANT.test(body.codeInterpretation) ? body.codeInterpretation : null;
  const etat = codeOf(body.ETAT);

  const inserted = (route === 'collect' && (etat === 200 || etat === 201)) || (route === 'disburse' && (etat === 300 || etat === 301));
  const sending = route === 'collect' || route === 'disburse';
  const twice = interpretation === 'DOUBLON_OPERATION_PROBABLE';
  // MMGate numbers no operation 0: on a payout it names none we could follow, and whatever the code
  // beside it, nobody says nothing left.
  if (route === 'disburse' && /^0+$/.test(idoperOf(body) ?? '')) return unknown(route, etat, interpretation);
  // Before any IDOPER is read: a duplicate creates nothing (study §4.1), the one beside it is not ours.
  if ((sending && etat === 600) || (twice && !(inserted && body.IDOPER))) {
    // A payout's duplicate is a 600, or its name alone: named beside another code with no IDOPER,
    // nobody knows whether the money left (story 08-14).
    if (route === 'disburse' && !body.IDOPER && etat !== 600 && etat !== null) return unknown(route, etat, interpretation);
    return body.IDOPER ? { kind: 'duplicate', unexpected: { route, etat, codeInterpretation: interpretation } } : { kind: 'duplicate' };
  }
  // Above 2^53 JSON already rounded it: it names an operation, we cannot say which.
  if (typeof body.IDOPER === 'number' && !Number.isSafeInteger(body.IDOPER)) return unknown(route, etat ?? codeOf(body.ETATO), interpretation);

  // An operation exists as soon as a collection or a payout names one, whatever its other code:
  // dropping it could charge, or pay, twice.
  if (sending) {
    const idoper = idoperOf(body);
    if (idoper) {
      const unexpected = inserted && !twice ? undefined : { route, etat, codeInterpretation: interpretation };
      // 200 only: a « send failed » (201) asks nobody to dial.
      const orange = route === 'collect' ? orangeOf(body, etat === 200 && !twice) : null;
      const mismatch = route === 'disburse' && sent ? mismatchOf(body, sent) : null;
      return { kind: 'accepted', idoper, ...(unexpected ? { unexpected } : {}), ...(orange ? { orange } : {}), ...(mismatch ? { mismatch } : {}) };
    }
    // A payout naming an operation we cannot read: the money may have left, whatever its code.
    if (route === 'disburse' && body.IDOPER != null && typeof body.IDOPER !== 'string') return unknown(route, etat, interpretation);
  }

  // The interpretations name their case whatever the number says.
  if (interpretation === 'V2_TOKEN_REQUIRED' || interpretation === 'V2_TOKEN_INVALID') return { kind: 'auth' };
  if (interpretation === 'V2_BODY_INVALID' || interpretation === 'V2_IDOPER_REQUIRED') return { kind: 'invalid' };
  if (interpretation === 'V2_ROUTE_UNKNOWN') return unknown(route, etat, interpretation);
  if (etat === 308 || etat === 309) return { kind: 'auth' };

  switch (route) {
    case 'status': {
      // The tracking code lives in ETATO; an unknown id answers ETAT 404 (probed 14/12).
      if ('ETATO' in body) {
        const etato = codeOf(body.ETATO);
        const named = idoperOf(body);
        if (asked !== undefined && named !== asked && (named !== null || etato === 400)) return unknown(route, etato, interpretation);
        if (etato === 400) return { kind: 'succeeded' };
        if (etato === 401 || etato === 402) return { kind: 'pending' };
        if (etato === 403) return asked !== undefined && named === null ? { kind: 'cancelled', unnamed: true } : { kind: 'cancelled' };
        if (etato === 404) return { kind: 'not_found' };
        return unknown(route, etato, interpretation);
      }
      if (etat === 404) return { kind: 'not_found' };
      // A bare ETAT 400 here is a refused request, never « réussie ».
      if (etat === 400) return { kind: 'invalid' };
      return unknown(route, etat, interpretation);
    }
    case 'collect':
      // No IDOPER from here on. « Échec d'envoi »: nothing exists, the phone was never asked.
      if (etat === 201) return { kind: 'not_sent' };
      // A partner problem: MMGate does not say whether the phone was asked (its question 12).
      if (etat === 500 || etat === 501) return unknown(route, etat, interpretation);
      if (etat !== null && etat >= 202 && etat <= 205) return { kind: 'bad_number' };
      return common(route, etat, interpretation);
    case 'disburse':
      // No IDOPER from here on. 300 without one says nothing; 301 says « not sent », which a payout
      // does not take at its word (`disbursement-rule.ts`).
      if (etat === 301) return { kind: 'not_sent' };
      // The money may have left (MMGate does not say): never « ours to fix », which would send it again.
      if (etat === 500 || etat === 501) return unknown(route, etat, interpretation);
      if (etat === 302 || etat === 303 || etat === 304 || etat === 306) return { kind: 'identification' };
      if (etat === 310) return { kind: 'bad_number' };
      if (etat === 305) return { kind: 'ceiling' };
      if (etat === 307) return { kind: 'balance' };
      if (etat === 311) return { kind: 'modem_liquidity', max: amountOf(body.capaciteMaxUneOperation) };
      return common(route, etat, interpretation);
    case 'balance': {
      if (etat !== 200) return common(route, etat, interpretation);
      const amount = amountOf(body.SOLDE);
      return amount === null ? unknown(route, etat, interpretation) : { kind: 'solde', amount };
    }
  }
}

/** An Orange field counts when it holds something: `null`, `''` and `false` are absent. */
const holds = (value: unknown) => value !== undefined && value !== null && value !== '' && value !== false;

/**
 * The Orange fields of a collection, when it holds a code field or the documented mode (« NON » or `0`
 * must not turn an MTN payment into an Orange one). `expected`: the IDOPER came with 200; under
 * another code it may be another operation's or a send that failed, so its code is not shown.
 * The seconds: 180 when missing and never more, a decimal floored; ones we cannot read, or under one
 * second, give no code, so the reader never gets more time than the provider gave.
 */
function orangeOf(body: Record<string, unknown>, expected: boolean): OrangeAnswer | null {
  if (!holds(body.USSD_CLIENT) && !holds(body.TEL_URI) && body.MODE_ORANGE !== 'CLIENT_INITIE') return null;
  const seconds = holds(body.CLIENT_VALIDATION_SEC) ? Math.floor(amountOf(body.CLIENT_VALIDATION_SEC) ?? 0) : DIAL_SECONDS;
  return {
    code: expected && seconds > 0 ? dialCodeOf(body.USSD_CLIENT, body.TEL_URI) : null,
    amountXaf: amountOf(body.MONTANT_A_COMPOSER),
    validationSec: seconds > 0 ? Math.min(seconds, DIAL_SECONDS) : DIAL_SECONDS,
  };
}

/** A number as MMGate may write it, without its prefix and its spacing; null when it is no text. */
function nationalOf(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return String(value)
    .replace(/[\s().+-]/g, '')
    .replace(/^(?:00)?237(?=\d{9}$)/, '');
}

/**
 * A payout's `MONT` and `BENO` against what was asked (story 08-14). One that is absent says nothing;
 * one we cannot read is not what was asked.
 */
function mismatchOf(body: Record<string, unknown>, sent: { msisdn: string; amountXaf: number }): Mismatch | null {
  const amount = holds(body.MONT) && amountOf(body.MONT) !== sent.amountXaf;
  const recipient = holds(body.BENO) && nationalOf(body.BENO) !== sent.msisdn;
  if (amount && recipient) return 'both';
  return amount ? 'amount' : recipient ? 'recipient' : null;
}

/** The codes collections and payouts share. */
function common(route: ProviderRoute, etat: number | null, interpretation: string | null): ProviderAnswer {
  if (etat === 500 || etat === 501) return { kind: 'auth' };
  if (etat === 900 || (etat === 400 && route !== 'balance')) return { kind: 'invalid' };
  return unknown(route, etat, interpretation);
}

function unknown(route: ProviderRoute, etat: number | null, codeInterpretation: string | null): ProviderAnswer {
  return { kind: 'unknown', raw: { route, etat, codeInterpretation } };
}
