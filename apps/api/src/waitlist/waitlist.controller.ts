import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AdminRole, Role, waitlistSignupSchema, type WaitlistSignupDto } from '@roadaid/shared';
import { AdminRoles } from '../common/decorators/admin-roles.decorator';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AdminRolesGuard } from '../common/guards/admin-roles.guard';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { HOUR, LimitPerIp } from '../common/throttling/rate-limits';
import { WaitlistService } from './waitlist.service';

@Controller('public/waitlist')
export class PublicWaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  /** "Not in Abuja?" form on roadaid.ng. Loose per-IP limit: many phones share one carrier address. */
  @Public()
  @LimitPerIp(20, HOUR)
  @Post()
  @HttpCode(HttpStatus.OK)
  join(@Body(new ZodValidationPipe(waitlistSignupSchema)) dto: WaitlistSignupDto) {
    return this.waitlist.join(dto);
  }
}

@Controller('admin/waitlist')
@UseGuards(JwtAuthGuard, RolesGuard, AdminRolesGuard)
@Roles(Role.ADMIN)
@AdminRoles(AdminRole.SUPER_ADMIN, AdminRole.OPERATIONS)
export class AdminWaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Get()
  list(@Query('city') city?: string) {
    return this.waitlist.list(city);
  }

  @Post(':id/delete')
  @HttpCode(HttpStatus.OK)
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthenticatedUser, @Req() req: { ip?: string }) {
    return this.waitlist.remove(id, { id: admin.id, role: admin.adminRole || 'ADMIN', ip: req.ip });
  }
}
