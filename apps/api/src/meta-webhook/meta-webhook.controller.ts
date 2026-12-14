import { Controller, Get, Header, HttpCode, HttpStatus, Inject, Logger, NotFoundException, Post, Query, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiError } from '../common/errors/api-error.js';
import type { RawBodyRequest } from '../common/http/raw-body.js';
import { clientIp } from '../common/client-ip.js';
import { WHATSAPP_WEBHOOK_CONFIG, type WhatsAppWebhookConfig } from './config.js';
import { FailureLimiter } from './failure-limiter.js';
import { verifyMetaSignature, verifyTokenMatches } from './signature.js';
import { MetaWebhookService, type WebhookTally } from './meta-webhook.service.js';

/** What Meta sends as `hub.challenge` (an integer); anything else is not echoed. */
const CHALLENGE = /^[A-Za-z0-9_-]{1,128}$/;

const refusedHandshake = () => new ApiError(HttpStatus.FORBIDDEN, 'WEBHOOK_VERIFY_REFUSED', 'Vérification refusée.');
const badSignature = () => new ApiError(HttpStatus.UNAUTHORIZED, 'WEBHOOK_SIGNATURE_INVALID', 'Signature invalide.');
const tooManyFailures = () => new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Trop de tentatives : réessayez plus tard.');

/**
 * Refused requests (bad signature, bad handshake) per client address and minute before 429:
 * generous, since only forgers fail. WHATSAPP_WEBHOOK_FAILURE_LIMIT changes it (the e2e suite).
 */
const failureLimit = () => Number(process.env.WHATSAPP_WEBHOOK_FAILURE_LIMIT) || 60;

/**
 * Meta's WhatsApp webhook (story 03-06, shared by every domain since 11-02), at the root (`/webhooks/whatsapp`, not a resource of
 * the client, out of the OpenAPI document). Anyone on the internet can call it: only a body
 * signed with the app secret is read. No throttling (Meta's bursts come from its own
 * addresses): the signature is the gate. Refused requests are counted per address (60 a minute,
 * then 429, `FailureLimiter`), and only the first one of a window and the one reaching the limit
 * are logged. Off (404) without its configuration.
 */
@ApiExcludeController()
@SkipThrottle()
@Controller('webhooks/whatsapp')
export class MetaWebhookController {
  private readonly logger = new Logger(MetaWebhookController.name);
  private readonly failures = new FailureLimiter({ limit: failureLimit(), windowMs: 60_000 });

  constructor(
    @Inject(WHATSAPP_WEBHOOK_CONFIG) private readonly config: WhatsAppWebhookConfig | null,
    private readonly webhook: MetaWebhookService,
  ) {}

  /** The verify handshake: `hub.mode=subscribe` and our token → the challenge as text; else 403. */
  @Get()
  @Header('content-type', 'text/plain; charset=utf-8')
  @Header('cache-control', 'no-store')
  handshake(
    @Req() req: RawBodyRequest,
    @Query('hub.mode') mode: unknown,
    @Query('hub.verify_token') token: unknown,
    @Query('hub.challenge') challenge: unknown,
  ): string {
    const config = this.on();
    const right =
      mode === 'subscribe' &&
      Boolean(config.verifyToken) &&
      verifyTokenMatches(token, config.verifyToken!) &&
      typeof challenge === 'string' &&
      CHALLENGE.test(challenge);
    if (!right) throw this.refuse(req, refusedHandshake(), 'WEBHOOK_VERIFY_REFUSED');
    return challenge as string;
  }

  /**
   * An event: the signature over the raw bytes first (401, nothing read), then the JSON (400 when
   * a signed body is not JSON), then 200 whatever the content, so Meta does not retry what we
   * chose to drop; but 503 when an inbound message could not be processed (a transient error, its
   * replay row rolled back), so Meta sends it again. Processing errors are logged without the payload.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  async receive(@Req() req: RawBodyRequest): Promise<WebhookTally> {
    const config = this.on();
    const raw = req.body;
    // A signed request is never throttled: the limit only applies to refused ones.
    if (!Buffer.isBuffer(raw) || !verifyMetaSignature(raw, req.headers['x-hub-signature-256'], config.appSecret))
      throw this.refuse(req, badSignature(), 'WEBHOOK_SIGNATURE_INVALID');
    let body: unknown;
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      this.logger.warn('WhatsApp webhook body is not JSON', { errorCode: 'WEBHOOK_BODY_INVALID' });
      throw new ApiError(HttpStatus.BAD_REQUEST, 'WEBHOOK_BODY_INVALID', 'Corps invalide.');
    }
    const tally = await this.webhook.receive(body, config.phoneNumberId);
    if (tally.retry > 0) throw new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'WEBHOOK_RETRY', 'Réessayez plus tard.');
    return tally;
  }

  /** Counts a refused request for its address: 429 past the limit; the log is sampled. */
  private refuse(req: RawBodyRequest, refusal: ApiError, errorCode: string): ApiError {
    const address = clientIp(req);
    if (this.failures.blocked(address)) return tooManyFailures();
    const count = this.failures.record(address);
    if (this.failures.worthLogging(count)) this.logger.warn('WhatsApp webhook request refused', { errorCode, count });
    return refusal;
  }

  private on(): WhatsAppWebhookConfig {
    if (!this.config) throw new NotFoundException();
    return this.config;
  }
}
