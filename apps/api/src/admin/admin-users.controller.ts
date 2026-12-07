import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AdminRole, Role } from '@roadaid/shared';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { AdminRolesGuard } from '../common/guards/admin-roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { AdminRoles } from '../common/decorators/admin-roles.decorator';
import { AuthenticatedUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { adminPasswordSchema, AdminUsersService, CreateAdminUserDto, createAdminUserSchema } from './admin-users.service';

@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard, AdminRolesGuard)
@Roles(Role.ADMIN)
@AdminRoles(AdminRole.SUPER_ADMIN)
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  list() { return this.users.list(); }

  @Post()
  create(@Body(new ZodValidationPipe(createAdminUserSchema)) dto: CreateAdminUserDto, @CurrentUser() admin: AuthenticatedUser, @Req() req: any) {
    return this.users.create(dto, { id: admin.id, role: admin.adminRole || 'ADMIN', ip: req.ip });
  }

  @Post(':id/role')
  @HttpCode(HttpStatus.OK)
  setRole(@Param('id') id: string, @Body('adminRole') adminRole: AdminRole, @CurrentUser() admin: AuthenticatedUser, @Req() req: any) {
    return this.users.setRole(id, adminRole, { id: admin.id, role: admin.adminRole || 'ADMIN', ip: req.ip });
  }

  @Post(':id/disable')
  @HttpCode(HttpStatus.OK)
  disable(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser, @Req() req: any) {
    return this.users.setActive(id, false, { id: admin.id, role: admin.adminRole || 'ADMIN', ip: req.ip });
  }

  @Post(':id/enable')
  @HttpCode(HttpStatus.OK)
  enable(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser, @Req() req: any) {
    return this.users.setActive(id, true, { id: admin.id, role: admin.adminRole || 'ADMIN', ip: req.ip });
  }

  @Post(':id/password')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Param('id') id: string, @Body(new ZodValidationPipe(adminPasswordSchema)) body: { password: string }, @CurrentUser() admin: AuthenticatedUser, @Req() req: any) {
    return this.users.resetPassword(id, body.password, { id: admin.id, role: admin.adminRole || 'ADMIN', ip: req.ip });
  }
}
