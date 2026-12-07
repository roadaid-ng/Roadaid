import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ABUJA_SERVICE_AREA_ERROR, FuelDetailsDto, isWithinAbujaServiceArea, QuoteRequestDto, ServiceType, TowingDetailsDto } from '@roadaid/shared';
import { MapsService } from '../maps/maps.service';
import { commercialSplit } from './commercial-split';

@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService, private readonly maps: MapsService) {}

  async rates() {
    const rules = await this.prisma.pricingRule.findMany({ where: { active: true }, orderBy: { serviceType: 'asc' } });
    return rules.map((rule) => ({
      serviceType: rule.serviceType,
      baseKobo: Number(rule.baseKobo),
      perLitreKobo: Number(rule.perLitreKobo),
      perKmKobo: Number(rule.perKmKobo),
      towingFreeKm: rule.towingFreeKm,
    }));
  }

  async quote(dto: QuoteRequestDto) {
    if (!isWithinAbujaServiceArea(dto.pickup)) {
      throw new BadRequestException({ code: 'OUTSIDE_ABUJA_SERVICE_AREA', message: ABUJA_SERVICE_AREA_ERROR });
    }
    if (dto.serviceType === ServiceType.TOWING && !isWithinAbujaServiceArea((dto.details as TowingDetailsDto).destination)) {
      throw new BadRequestException({ code: 'OUTSIDE_ABUJA_SERVICE_AREA', message: ABUJA_SERVICE_AREA_ERROR });
    }
    const [rule, commission] = await Promise.all([
      this.prisma.pricingRule.findUnique({ where: { serviceType: dto.serviceType } }),
      this.prisma.commissionSettings.findUnique({ where: { serviceType: dto.serviceType } }),
    ]);
    if (!rule || !rule.active) throw new NotFoundException({ code: 'PRICING_UNAVAILABLE', message: 'Pricing is unavailable for this service' });
    if (!commission) throw new NotFoundException({ code: 'COMMISSION_UNAVAILABLE', message: 'Commission settings are unavailable' });
    let distanceMeters = 0;
    let variableKobo = 0n;
    if (dto.serviceType === ServiceType.FUEL) {
      variableKobo = rule.perLitreKobo * BigInt((dto.details as FuelDetailsDto).litres);
    } else if (dto.serviceType === ServiceType.TOWING) {
      const destination = (dto.details as TowingDetailsDto).destination;
      distanceMeters = (await this.maps.route(dto.pickup, destination, 'PRICE')).distanceMeters;
      const freeMeters = Math.round(rule.towingFreeKm * 1000);
      const chargeableMeters = Math.max(0, distanceMeters - freeMeters);
      variableKobo = (rule.perKmKobo * BigInt(chargeableMeters) + 999n) / 1000n;
    }
    const subtotal = rule.baseKobo + variableKobo;
    const priceKobo = subtotal > rule.minKobo ? subtotal : rule.minKobo;
    if (priceKobo > BigInt(Number.MAX_SAFE_INTEGER)) throw new BadRequestException('Calculated price exceeds the supported range');
    const split = commercialSplit(dto.serviceType, priceKobo, { variableKobo: variableKobo.toString() }, commission.commissionBps);
    return {
      serviceType: dto.serviceType,
      priceKobo,
      distanceMeters,
      breakdown: {
        baseKobo: Number(rule.baseKobo),
        variableKobo: Number(variableKobo),
        minKobo: Number(rule.minKobo),
        perLitreKobo: Number(rule.perLitreKobo),
        commissionBps: commission.commissionBps,
        platformFeeKobo: Number(split.platformFeeKobo),
        providerPayoutKobo: Number(split.providerPayoutKobo),
      },
    };
  }
}
