import { ServiceUnavailableException } from '@nestjs/common';

/**
 * A 503 that is an answer, not a fault: the health check saying the database is down (story
 * 13-05). It is logged like any 5xx but never sent to the error service: the route is public
 * and unthrottled, so an outage would spend the quota and trip the error-spike alert, and the
 * uptime monitor already reports it.
 */
export class ExpectedOutage extends ServiceUnavailableException {}
