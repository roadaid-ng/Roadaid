import { Body, Controller, Get, Headers, Param, Post, UseGuards } from '@nestjs/common';
import { cancelRequestSchema, CancelRequestDto, createServiceRequestSchema, CreateServiceRequestDto, Role } from '@roadaid/shared';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { RequestsService } from './requests.service';
import { MINUTE, Limit } from '../common/throttling/rate-limits';

@Controller('requests')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CUSTOMER, Role.PROVIDER)
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}
  @Limit(10, MINUTE) @Post() create(@CurrentUser('id') id: string, @Headers('idempotency-key') idempotencyKey: string | undefined, @Body(new ZodValidationPipe(createServiceRequestSchema)) dto: CreateServiceRequestDto) { return this.requests.create(id, dto, idempotencyKey); }
  @Get() list(@CurrentUser('id') id: string) { return this.requests.listOwned(id); }
  @Get(':id') detail(@CurrentUser('id') customerId: string, @Param('id') id: string) { return this.requests.getOwned(customerId, id); }
  @Post(':id/search-again') searchAgain(@CurrentUser('id') customerId: string, @Param('id') id: string) { return this.requests.searchAgainOwned(customerId, id); }
  @Post(':id/cancel') cancel(@CurrentUser('id') customerId: string, @Param('id') id: string, @Body(new ZodValidationPipe(cancelRequestSchema)) dto: CancelRequestDto) { return this.requests.cancelOwned(customerId, id, dto.reason); }
  @Post(':id/rating') rate(@CurrentUser('id') customerId: string, @Param('id') id: string, @Body() body: { rating: number; review?: string }) { return this.requests.rateOwned(customerId, id, body.rating, body.review); }
  @Post(':id/dispute') dispute(@CurrentUser('id') customerId: string, @Param('id') id: string, @Body('reason') reason: string) { return this.requests.disputeOwned(customerId, id, reason); }
}
