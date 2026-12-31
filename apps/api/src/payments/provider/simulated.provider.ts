import { randomUUID } from 'node:crypto';
import { normalise, type ProviderAnswer } from './normalise.js';
import { type MoneyRequest, type PaymentProvider, ProviderUnreachable } from './payment-provider.js';

/**
 * The scripts, by the number's last digit (gap G11: MMGate has no sandbox). Each step is the body
 * MMGate would answer, read through `normalise` like the real one:
 * - …3: inserted, then refused on the phone (402, then 403);
 * - …6: probable duplicate (600), nothing created;
 * - …9: the call times out (30 s, G9): inserted or not, nobody knows;
 * - any other digit (…0 the documented one): inserted (200), awaiting validation (402), paid (400).
 */
type Script = 'pays' | 'refused';

const STATUS_STEPS: Record<Script, readonly number[]> = {
  pays: [402, 400],
  refused: [402, 403],
};

/**
 * The provider of development and tests (`PAYMENT_PROVIDER=simulated`, the default outside
 * production, refused in production). No money, no network. An operation's script is kept in memory
 * by IDOPER, which also carries it (`SIM-<script>-…`): after a restart a status read starts the
 * script again from its first step, never answers paid at once.
 */
export class SimulatedProvider implements PaymentProvider {
  readonly name = 'simulated' as const;
  private readonly steps = new Map<string, number>();

  async collect(request: MoneyRequest): Promise<ProviderAnswer> {
    const last = request.msisdn.at(-1);
    if (last === '9') throw new ProviderUnreachable('timeout');
    if (last === '6') return normalise('collect', { ETAT: 600, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE', requiresConfirmDuplicate: true });
    const script: Script = last === '3' ? 'refused' : 'pays';
    const idoper = `SIM-${script}-${randomUUID()}`;
    this.steps.set(idoper, 0);
    return normalise('collect', { IDOPER: idoper, ETAT: 200, MONT: request.amountXaf, partner_ref: request.partnerRef, api: 'v2' });
  }

  async disburse(request: MoneyRequest): Promise<ProviderAnswer> {
    const idoper = `SIM-pays-${randomUUID()}`;
    this.steps.set(idoper, 0);
    return normalise('disburse', { IDOPER: idoper, ETAT: 300, MONT: request.amountXaf, partner_ref: request.partnerRef, api: 'v2' });
  }

  async status(idoper: string): Promise<ProviderAnswer> {
    const script = /^SIM-(pays|refused)-/.exec(idoper)?.[1] as Script | undefined;
    if (!script) return normalise('status', { ETAT: 404, message: 'Transaction inexistante' });
    const steps = STATUS_STEPS[script];
    const step = this.steps.get(idoper) ?? 0;
    this.steps.set(idoper, Math.min(step + 1, steps.length - 1));
    return normalise('status', { IDOPER: idoper, ETATO: steps[Math.min(step, steps.length - 1)] }, idoper);
  }

  async balance(): Promise<ProviderAnswer> {
    return normalise('balance', { ETAT: 200, SOLDE: 0, api: 'v2' });
  }
}
