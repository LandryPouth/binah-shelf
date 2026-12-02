import { Controller, Get, Header, HttpCode, HttpStatus, Inject, Logger, NotFoundException, Post, Query, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiError } from '../../common/errors/api-error.js';
import type { RawBodyRequest } from '../../common/http/raw-body.js';
import { WHATSAPP_WEBHOOK_CONFIG, type WhatsAppWebhookConfig } from './config.js';
import { verifyMetaSignature, verifyTokenMatches } from './signature.js';
import { WhatsAppWebhookService } from './whatsapp-webhook.service.js';

/** What Meta sends as `hub.challenge` (an integer); anything else is not echoed. */
const CHALLENGE = /^[A-Za-z0-9_-]{1,128}$/;

const refusedHandshake = () => new ApiError(HttpStatus.FORBIDDEN, 'WEBHOOK_VERIFY_REFUSED', 'Vérification refusée.');

/**
 * Meta's WhatsApp webhook (story 03-06), at the root (`/webhooks/whatsapp`, not a resource of
 * the client, out of the OpenAPI document). Anyone on the internet can call it: only a body
 * signed with the app secret is read. No throttling (Meta's bursts come from its own
 * addresses): the signature is the gate. Off (404) without its configuration.
 */
@ApiExcludeController()
@SkipThrottle()
@Controller('webhooks/whatsapp')
export class WhatsAppWebhookController {
  private readonly logger = new Logger(WhatsAppWebhookController.name);

  constructor(
    @Inject(WHATSAPP_WEBHOOK_CONFIG) private readonly config: WhatsAppWebhookConfig | null,
    private readonly webhook: WhatsAppWebhookService,
  ) {}

  /** The verify handshake: `hub.mode=subscribe` and our token → the challenge as text; else 403. */
  @Get()
  @Header('content-type', 'text/plain; charset=utf-8')
  @Header('cache-control', 'no-store')
  handshake(
    @Query('hub.mode') mode: unknown,
    @Query('hub.verify_token') token: unknown,
    @Query('hub.challenge') challenge: unknown,
  ): string {
    const config = this.on();
    if (mode !== 'subscribe' || !config.verifyToken || !verifyTokenMatches(token, config.verifyToken)) throw refusedHandshake();
    if (typeof challenge !== 'string' || !CHALLENGE.test(challenge)) throw refusedHandshake();
    return challenge;
  }

  /**
   * An event: the signature over the raw bytes first (401, nothing read), then the JSON (400 when
   * a signed body is not JSON), then 200 whatever the content, so Meta does not retry what we
   * chose to drop. Processing errors are logged without the payload.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  async receive(@Req() req: RawBodyRequest): Promise<void> {
    const config = this.on();
    const raw = req.body;
    if (!Buffer.isBuffer(raw) || !verifyMetaSignature(raw, req.headers['x-hub-signature-256'], config.appSecret)) {
      this.logger.warn('WhatsApp webhook signature refused', { errorCode: 'WEBHOOK_SIGNATURE_INVALID' });
      throw new ApiError(HttpStatus.UNAUTHORIZED, 'WEBHOOK_SIGNATURE_INVALID', 'Signature invalide.');
    }
    let body: unknown;
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      this.logger.warn('WhatsApp webhook body is not JSON', { errorCode: 'WEBHOOK_BODY_INVALID' });
      throw new ApiError(HttpStatus.BAD_REQUEST, 'WEBHOOK_BODY_INVALID', 'Corps invalide.');
    }
    await this.webhook.receive(body, config.phoneNumberId);
  }

  private on(): WhatsAppWebhookConfig {
    if (!this.config) throw new NotFoundException();
    return this.config;
  }
}
