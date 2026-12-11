import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { quoteRequestSchema, QuoteRequestDto, Role } from '@roadaid/shared';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { PricingService } from './pricing.service';
import { MINUTE, Limit } from '../common/throttling/rate-limits';

@Controller('pricing')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CUSTOMER, Role.PROVIDER)
export class PricingController {
  constructor(private readonly pricing: PricingService) {}
  /** Current customer-facing rates, such as today's fuel price per litre. The quote stays the price of record. */
  @Get('rates') rates() { return this.pricing.rates(); }
  @Limit(30, MINUTE) // a towing quote calls Google Routes
  @Post('quote') quote(@Body(new ZodValidationPipe(quoteRequestSchema)) dto: QuoteRequestDto) { return this.pricing.quote(dto); }
}
