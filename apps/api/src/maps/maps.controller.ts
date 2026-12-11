import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Role } from '@roadaid/shared';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { MapsService } from './maps.service';
import { HOUR, MINUTE, Limit, LimitShared } from '../common/throttling/rate-limits';

type Coordinate = { lat: number; lng: number };

@Controller('maps')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CUSTOMER, Role.PROVIDER)
// Every call here is billed by Google. Route refetches each ~110 m the responder moves (~9–15 a minute while driving).
@LimitShared('maps', 600, HOUR)
export class MapsController {
  constructor(private readonly maps: MapsService) {}

  @Limit(30, MINUTE)
  @Post('autocomplete')
  autocomplete(@Body() body: { input?: string; location?: Coordinate }) {
    return this.maps.autocomplete(body.input ?? '', body.location);
  }

  @Limit(20, MINUTE)
  @Post('place')
  place(@Body('placeId') placeId: string) {
    return this.maps.place(placeId);
  }

  @Limit(20, MINUTE)
  @Post('reverse')
  reverse(@Body() location: Coordinate) {
    return this.maps.reverse(location);
  }

  @Limit(40, MINUTE)
  @Post('route')
  route(@Body() body: { origin: Coordinate; destination: Coordinate }) {
    return this.maps.route(body.origin, body.destination);
  }
}
