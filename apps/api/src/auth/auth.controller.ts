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
import { HOUR, MINUTE, Limit, LimitPerIp, emailTracker, refreshTokenTracker } from '../common/throttling/rate-limits';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
    private readonly accountDeletion: AccountDeletionService,
  ) {}

  /** Delete the signed-in customer or provider account from the app (store and NDPA requirement). */
  @UseGuards(JwtAuthGuard)
  @Limit(5, HOUR)
  @Post('account/delete')
  @HttpCode(HttpStatus.OK)
  async deleteAccount(@CurrentUser('id') userId: string, @Req() req: any) {
    return this.accountDeletion.deleteAccount(userId, req.ip);
  }

  @Public()
  // At most 3 codes a day per number and per app install, and 600 a day to numbers with no account: AuthService.requestOtp.
  // The per-IP limit is loose on purpose (many phones share one carrier address): a real address rarely sees
  // 30 brand-new sign-ups in an hour, a script reaches it in seconds.
  @LimitPerIp(30, HOUR)
  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  async requestOtp(@Body(new ZodValidationPipe(requestOtpSchema)) dto: RequestOtpDto) {
    return this.authService.requestOtp(dto.phone, dto.deviceId);
  }

  @Public()
  @LimitPerIp(20, 10 * MINUTE) // per code: 5 tries in AuthService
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
  @LimitPerIp(20, 10 * MINUTE) // per account: 5 wrong PINs in AuthService
  @Post('pin/login')
  @HttpCode(HttpStatus.OK)
  async pinLogin(@Body(new ZodValidationPipe(pinLoginSchema)) dto: PinLoginDto, @Req() req: any) {
    return this.authService.pinLogin(dto.phone, dto.pin, dto.deviceKey, req.headers['user-agent']);
  }

  @UseGuards(JwtAuthGuard)
  @Limit(10, 15 * MINUTE)
  @Post('pin')
  @HttpCode(HttpStatus.OK)
  async setPin(@CurrentUser('id') userId: string, @Body(new ZodValidationPipe(setPinSchema)) dto: SetPinDto) {
    return this.authService.setPin(userId, dto.pin);
  }

  @Public()
  @Limit(30, MINUTE, refreshTokenTracker)
  @LimitPerIp(300, MINUTE) // flood cap only: many phones share one carrier address
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body('refreshToken') refreshToken: string, @Req() req: any) {
    const deviceInfo = req.headers['user-agent'];
    return this.authService.refreshToken(refreshToken, deviceInfo);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Body('refreshToken') refreshToken: string, @Body('pushToken') pushToken?: unknown) {
    return this.authService.logout(refreshToken, pushToken);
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
  @Limit(5, 15 * MINUTE, emailTracker) // per admin email, from any address
  @LimitPerIp(20, 15 * MINUTE)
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
