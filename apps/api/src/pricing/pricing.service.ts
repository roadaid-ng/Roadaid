import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ABUJA_SERVICE_AREA_ERROR, FuelDetailsDto, isWithinAbujaServiceArea, QuoteRequestDto, ServiceType, TowingDetailsDto } from '@roadaid/shared';
import { MapsService } from '../maps/maps.service';
import { commercialSplit } from './commercial-split';

@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService, private readonly maps: MapsService) {}

  async quote(dto: QuoteRequestDto) {
    if (!isWithinAbujaServiceArea(dto.pickup)) {
      throw new BadRequestException({ code: 'OUTSIDE_ABUJA_SERVICE_AREA', message: ABUJA_SERVICE_AREA_ERROR });
    }
    if (dto.serviceType === ServiceType.TOWING && !isWithinAbujaServiceArea((dto.details as TowingDetailsDto).destination)) {
      throw new BadRequestException({ code: 'OUTSIDE_ABUJA_SERVICE_AREA', message: ABUJA_SERVICE_AREA_ERROR });
    }
    const rule = await this.prisma.pricingRule.findUnique({ where: { serviceType: dto.serviceType } });
    if (!rule || !rule.active) throw new NotFoundException({ code: 'PRICING_UNAVAILABLE', message: 'Pricing is unavailable for this service' });
    let distanceMeters = 0;
    let variableKobo = 0n;
    if (dto.serviceType === ServiceType.FUEL) {
      variableKobo = rule.perLitreKobo * BigInt((dto.details as FuelDetailsDto).litres);
    } else if (dto.serviceType === ServiceType.TOWING) {
      const destination = (dto.details as TowingDetailsDto).destination;
      distanceMeters = (await this.maps.route(dto.pickup, destination)).distanceMeters;
      const freeMeters = Math.round(rule.towingFreeKm * 1000);
      const chargeableMeters = Math.max(0, distanceMeters - freeMeters);
      variableKobo = (rule.perKmKobo * BigInt(chargeableMeters) + 999n) / 1000n;
    }
    const subtotal = rule.baseKobo + variableKobo;
    const priceKobo = subtotal > rule.minKobo ? subtotal : rule.minKobo;
    if (priceKobo > BigInt(Number.MAX_SAFE_INTEGER)) throw new BadRequestException('Calculated price exceeds the supported range');
    const split = commercialSplit(dto.serviceType, priceKobo, { variableKobo: variableKobo.toString() });
    return {
      serviceType: dto.serviceType,
      priceKobo,
      distanceMeters,
      breakdown: {
        baseKobo: Number(rule.baseKobo),
        variableKobo: Number(variableKobo),
        minKobo: Number(rule.minKobo),
        platformFeeKobo: Number(split.platformFeeKobo),
        providerPayoutKobo: Number(split.providerPayoutKobo),
      },
    };
  }
}
