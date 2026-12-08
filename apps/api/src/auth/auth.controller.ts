import {
  Controller,
  Post,
  Body,
  UseGuards,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { AccountDeletionService } from './account-deletion.service';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import {
  requestOtpSchema,
  verifyOtpSchema,
  setPinSchema,
  pinLoginSchema,
  adminLoginSchema,
  updateProfileSchema,
  deviceTokenSchema,
  RequestOtpDto,
  VerifyOtpDto,
  SetPinDto,
  PinLoginDto,
  AdminLoginDto,
  UpdateProfileDto,
  DeviceTokenDto,
} from '@roadaid/shared';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
    private readonly accountDeletion: AccountDeletionService,
  ) {}

  /** Delete the signed-in customer or provider account from the app (store and NDPA requirement). */
  @UseGuards(JwtAuthGuard)
  @Post('account/delete')
  @HttpCode(HttpStatus.OK)
  async deleteAccount(@CurrentUser('id') userId: string, @Req() req: any) {
    return this.accountDeletion.deleteAccount(userId, req.ip);
  }

  @Public()
  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  async requestOtp(@Body(new ZodValidationPipe(requestOtpSchema)) dto: RequestOtpDto) {
    return this.authService.requestOtp(dto.phone);
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  async verifyOtp(
    @Body(new ZodValidationPipe(verifyOtpSchema)) dto: VerifyOtpDto,
    @Req() req: any,
  ) {
    const deviceInfo = req.headers['user-agent'];
    return this.authService.verifyOtp(dto.phone, dto.code, deviceInfo);
  }

  @Public()
  @Post('pin/login')
  @HttpCode(HttpStatus.OK)
  async pinLogin(@Body(new ZodValidationPipe(pinLoginSchema)) dto: PinLoginDto, @Req() req: any) {
    return this.authService.pinLogin(dto.phone, dto.pin, dto.deviceKey, req.headers['user-agent']);
  }

  @UseGuards(JwtAuthGuard)
  @Post('pin')
  @HttpCode(HttpStatus.OK)
  async setPin(@CurrentUser('id') userId: string, @Body(new ZodValidationPipe(setPinSchema)) dto: SetPinDto) {
    return this.authService.setPin(userId, dto.pin);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body('refreshToken') refreshToken: string, @Req() req: any) {
    const deviceInfo = req.headers['user-agent'];
    return this.authService.refreshToken(refreshToken, deviceInfo);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Body('refreshToken') refreshToken: string) {
    return this.authService.logout(refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Post('profile')
  @HttpCode(HttpStatus.OK)
  async updateProfile(
    @CurrentUser('id') userId: string,
    @Body(new ZodValidationPipe(updateProfileSchema)) dto: UpdateProfileDto,
  ) {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        fullName: dto.fullName,
        email: dto.email,
      },
      select: {
        id: true,
        phone: true,
        email: true,
        fullName: true,
        role: true,
        avatarUrl: true,
      },
    });
  }
}

@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async adminLogin(
    @Body(new ZodValidationPipe(adminLoginSchema)) dto: AdminLoginDto,
    @Req() req: any,
  ) {
    const deviceInfo = req.headers['user-agent'];
    return this.authService.adminLogin(dto.email, dto.password, deviceInfo);
  }
}

@Controller('devices')
export class DevicesController {
  constructor(private readonly authService: AuthService) {}

  @UseGuards(JwtAuthGuard)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async registerDevice(
    @CurrentUser('id') userId: string,
    @Body(new ZodValidationPipe(deviceTokenSchema)) dto: DeviceTokenDto,
  ) {
    return this.authService.registerDevice(userId, dto);
  }
}
