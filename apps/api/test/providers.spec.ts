import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { ProvidersService } from '../src/providers/providers.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { RealtimeGateway } from '../src/realtime/realtime.gateway';
import {
  OnboardingStatus,
  ApprovalStatus,
  ProviderAvailability,
  Role,
  ServiceType,
  DocumentType,
  locationUpdateSchema,
} from '@roadaid/shared';
import { WalletService } from '../src/wallet/wallet.service';

describe('ProvidersService & Availability Invariants (Phase 1)', () => {
  let service: ProvidersService;
  let prisma: any;
  let storage: any;
  let realtimeGateway: any;
  let wallet: any;

  beforeEach(async () => {
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn(async (callback: (tx: any) => unknown) => callback(prisma)),
      $executeRaw: jest.fn().mockResolvedValue(1),
      user: {
        update: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({ id: 'prov-1', role: Role.PROVIDER, lastLoginAt: new Date() }),
      },
      providerProfile: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
        update: jest.fn(),
      },
      serviceRequest: { update: jest.fn(), findFirst: jest.fn().mockResolvedValue(null) },
      dispatchOffer: { count: jest.fn().mockResolvedValue(0), findFirst: jest.fn().mockResolvedValue(null) },
      providerService: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn(),
        upsert: jest.fn(),
      },
      providerDocument: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        deleteMany: jest.fn(),
      },
    };

    storage = {
      upload: jest.fn().mockResolvedValue({
        storageKey: 'providers/p1/doc-1.jpg',
        sizeBytes: 1024,
        mimeType: 'image/jpeg',
      }),
      delete: jest.fn().mockResolvedValue(true),
      getSignedUrl: jest.fn().mockResolvedValue('http://signed.url/doc'),
    };

    realtimeGateway = {
      emitProviderAvailability: jest.fn(),
      emitProviderLocation: jest.fn(),
      emitRequestEta: jest.fn(),
      emitProviderUpdated: jest.fn(),
    };
    wallet = { commissionPolicy: jest.fn().mockResolvedValue({ dueKobo: 0n, limitKobo: 1_500_000n, remainingKobo: 1_500_000n, blocked: false }) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProvidersService,
        { provide: PrismaService, useValue: prisma },
        { provide: 'STORAGE_SERVICE', useValue: storage },
        { provide: RealtimeGateway, useValue: realtimeGateway },
        { provide: WalletService, useValue: wallet },
      ],
    }).compile();

    service = module.get<ProvidersService>(ProvidersService);
  });

  describe('Provider Availability Invariants (Gate Requirement)', () => {
    it('locks each provider account to one service specialty', async () => {
      prisma.providerService.findFirst.mockResolvedValue({ serviceType: ServiceType.FUEL });
      await expect(service.applyService('prov-1', ServiceType.TOWING)).rejects.toMatchObject({ response: expect.objectContaining({ code: 'PROVIDER_SERVICE_LOCKED' }) });
      expect(prisma.providerService.upsert).not.toHaveBeenCalled();
    });
    it('INVARIANT 1: Unapproved provider CANNOT go online', async () => {
      prisma.providerProfile.findUnique.mockResolvedValue({
        userId: 'prov-1',
        onboardingStatus: OnboardingStatus.SUBMITTED, // NOT APPROVED
        services: [{ serviceType: ServiceType.FUEL, status: ApprovalStatus.APPROVED }],
        location: { receivedAt: new Date() },
        currentRequestId: null,
      });

      await expect(
        service.setAvailability('prov-1', ProviderAvailability.ONLINE),
      ).rejects.toThrow(BadRequestException);
    });

    it('INVARIANT 2: Approved provider with NO approved services CANNOT go online', async () => {
      prisma.providerProfile.findUnique.mockResolvedValue({
        userId: 'prov-1',
        onboardingStatus: OnboardingStatus.APPROVED,
        services: [
          { serviceType: ServiceType.FUEL, status: ApprovalStatus.REJECTED },
          { serviceType: ServiceType.TOWING, status: ApprovalStatus.PENDING },
        ], // None approved
        location: { receivedAt: new Date() },
        currentRequestId: null,
      });

      await expect(
        service.setAvailability('prov-1', ProviderAvailability.ONLINE),
      ).rejects.toThrow(BadRequestException);
    });

    it('INVARIANT 3: Approved provider with STALE location (>90s) CANNOT go online', async () => {
      const staleTime = new Date(Date.now() - 120 * 1000); // 120s old
      prisma.providerProfile.findUnique.mockResolvedValue({
        userId: 'prov-1',
        onboardingStatus: OnboardingStatus.APPROVED,
        services: [{ serviceType: ServiceType.FUEL, status: ApprovalStatus.APPROVED }],
        location: { receivedAt: staleTime },
        currentRequestId: null,
      });

      await expect(
        service.setAvailability('prov-1', ProviderAvailability.ONLINE),
      ).rejects.toThrow(BadRequestException);
    });

    it('INVARIANT 4: Provider with active job CANNOT change availability', async () => {
      prisma.providerProfile.findUnique.mockResolvedValue({
        userId: 'prov-1',
        onboardingStatus: OnboardingStatus.APPROVED,
        services: [{ serviceType: ServiceType.FUEL, status: ApprovalStatus.APPROVED }],
        location: { receivedAt: new Date() },
        currentRequestId: 'req-active-123', // Busy with job
      });

      await expect(
        service.setAvailability('prov-1', ProviderAvailability.ONLINE),
      ).rejects.toThrow(ConflictException);
    });

    it('SUCCESS: Fully approved provider with approved service and fresh GPS goes ONLINE', async () => {
      prisma.providerProfile.findUnique.mockResolvedValue({
        userId: 'prov-1',
        onboardingStatus: OnboardingStatus.APPROVED,
        services: [{ serviceType: ServiceType.FUEL, status: ApprovalStatus.APPROVED }],
        location: { receivedAt: new Date() },
        currentRequestId: null,
      });

      prisma.providerProfile.update.mockResolvedValue({
        userId: 'prov-1',
        availability: ProviderAvailability.ONLINE,
      });

      const res = await service.setAvailability('prov-1', ProviderAvailability.ONLINE);
      expect(res.availability).toBe(ProviderAvailability.ONLINE);
      expect(realtimeGateway.emitProviderAvailability).toHaveBeenCalledWith(
        'prov-1',
        ProviderAvailability.ONLINE,
      );
    });

    it('blocks an otherwise eligible provider who reached the cash commission limit', async () => {
      prisma.providerProfile.findUnique.mockResolvedValue({
        userId: 'prov-1',
        onboardingStatus: OnboardingStatus.APPROVED,
        services: [{ serviceType: ServiceType.FUEL, status: ApprovalStatus.APPROVED }],
        location: { receivedAt: new Date() },
        currentRequestId: null,
      });
      wallet.commissionPolicy.mockResolvedValue({ dueKobo: 1_500_000n, limitKobo: 1_500_000n, remainingKobo: 0n, blocked: true });
      await expect(service.setAvailability('prov-1', ProviderAvailability.ONLINE)).rejects.toMatchObject({ response: expect.objectContaining({ code: 'CASH_COMMISSION_LIMIT_REACHED' }) });
      expect(prisma.providerProfile.update).not.toHaveBeenCalled();
    });
  });

  describe('Asymmetric unified-app roles', () => {
    const profile = {
      businessName: 'Road Rescue',
      address: 'Abuja',
      vehicleMake: 'Toyota',
      vehicleModel: 'Hilux',
      vehiclePlate: 'ABC-123',
    };

    it('allows a brand-new customer-role identity to complete first-session provider registration', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'new-user', role: Role.CUSTOMER, lastLoginAt: null });
      prisma.providerProfile.upsert.mockResolvedValue({ userId: 'new-user' });
      await expect(service.updateProfile('new-user', profile)).resolves.toEqual({ userId: 'new-user' });
      expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'new-user' }, data: { role: Role.PROVIDER } });
    });

    it('accepts sign-up from older app versions, which send a business name and no person name', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'new-user', role: Role.CUSTOMER, lastLoginAt: null, fullName: null });
      prisma.providerProfile.upsert.mockResolvedValue({ userId: 'new-user' });
      await expect(service.updateProfile('new-user', profile)).resolves.toEqual({ userId: 'new-user' });
      expect(prisma.providerProfile.upsert.mock.calls[0][0].create.businessName).toBe('Road Rescue');
    });

    it('keeps a saved business name when the newer app saves vehicle details without one', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'prov-1', role: Role.PROVIDER });
      prisma.providerProfile.upsert.mockResolvedValue({ userId: 'prov-1' });
      await service.updateProfile('prov-1', { address: 'Abuja', vehicleMake: 'Toyota', vehicleModel: 'Hilux', vehiclePlate: 'ABC-123' });
      // undefined leaves the column alone in Prisma; null would erase it.
      expect(prisma.providerProfile.upsert.mock.calls[0][0].update.businessName).toBeUndefined();
    });

    it('blocks an established customer account from converting itself into a provider', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'customer-1', role: Role.CUSTOMER, lastLoginAt: new Date() });
      await expect(service.updateProfile('customer-1', profile)).rejects.toThrow(ForbiddenException);
      expect(prisma.providerProfile.upsert).not.toHaveBeenCalled();
    });
  });

  describe('Document Upload & Constraints', () => {
    it('rejects upload exceeding 8MB', async () => {
      const largeFile: any = {
        mimetype: 'image/jpeg',
        size: 9 * 1024 * 1024, // 9MB
      };

      await expect(
        service.uploadDocument('prov-1', largeFile, DocumentType.NATIONAL_ID),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects unsupported mime type (e.g. video or executable)', async () => {
      const invalidFile: any = {
        mimetype: 'video/mp4',
        size: 1024,
      };

      await expect(
        service.uploadDocument('prov-1', invalidFile, DocumentType.NATIONAL_ID),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a file whose bytes do not match its declared MIME type', async () => {
      const disguisedFile: any = {
        originalname: 'identity.jpg',
        mimetype: 'image/jpeg',
        size: 12,
        buffer: Buffer.from('not-a-jpeg'),
      };

      await expect(
        service.uploadDocument('prov-1', disguisedFile, DocumentType.NATIONAL_ID),
      ).rejects.toThrow(BadRequestException);
      expect(storage.upload).not.toHaveBeenCalled();
    });

    it('accepts a file with a valid signature', async () => {
      const jpegFile: any = {
        originalname: 'identity.jpg',
        mimetype: 'image/jpeg',
        size: 7,
        buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a]),
      };
      prisma.providerDocument.create.mockResolvedValue({ id: 'doc-1' });

      await expect(
        service.uploadDocument('prov-1', jpegFile, DocumentType.NATIONAL_ID),
      ).resolves.toEqual({ id: 'doc-1' });
      expect(storage.upload).toHaveBeenCalledWith(jpegFile, 'providers/prov-1');
      expect(realtimeGateway.emitProviderUpdated).toHaveBeenCalledWith('prov-1');
    });

    it('replaces a document an admin sent back when the provider uploads it again', async () => {
      const jpegFile: any = { originalname: 'licence.jpg', mimetype: 'image/jpeg', size: 7, buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a]) };
      prisma.providerDocument.create.mockResolvedValue({ id: 'doc-new' });
      prisma.providerDocument.findMany.mockResolvedValue([{ id: 'doc-old', storageKey: 'providers/prov-1/old.jpg' }]);

      await service.uploadDocument('prov-1', jpegFile, DocumentType.DRIVERS_LICENCE);

      expect(prisma.providerDocument.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { providerId: 'prov-1', docType: DocumentType.DRIVERS_LICENCE, status: 'REJECTED', id: { not: 'doc-new' } } }));
      expect(prisma.providerDocument.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['doc-old'] } } });
      expect(storage.delete).toHaveBeenCalledWith('providers/prov-1/old.jpg');
    });

    it('prevents deletion of an already approved document', async () => {
      prisma.providerDocument.findUnique.mockResolvedValue({
        id: 'doc-1',
        providerId: 'prov-1',
        status: ApprovalStatus.APPROVED, // Already approved
      });

      await expect(service.deleteDocument('prov-1', 'doc-1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('Location batch recovery', () => {
    it('persists a buffered batch in one transaction and emits only the newest point', async () => {
      const newest = { lat: 9.2, lng: 7.2, accuracy: 10, recordedAt: new Date().toISOString() };
      const oldest = { lat: 9.1, lng: 7.1, accuracy: 10, recordedAt: new Date(Date.now() - 30_000).toISOString() };
      prisma.providerProfile.findUnique.mockResolvedValue({ userId: 'prov-1', currentRequestId: 'request-1' });
      prisma.$queryRaw.mockResolvedValueOnce([{ recorded_at: new Date(newest.recordedAt) }]).mockResolvedValueOnce([]);
      await expect(service.updateLocationBatch('prov-1', [newest, oldest])).resolves.toMatchObject({ accepted: 2, latestAccepted: true });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
      expect(realtimeGateway.emitProviderLocation).toHaveBeenCalledWith('request-1', expect.objectContaining({ providerId: 'prov-1', lat: newest.lat, lng: newest.lng }));
    });

    it('does not emit a delayed point that loses the monotonic latest-location write', async () => {
      const point = { lat: 9.1, lng: 7.1, accuracy: 10, recordedAt: new Date(Date.now() - 30_000).toISOString() };
      prisma.providerProfile.findUnique.mockResolvedValue({ userId: 'prov-1', currentRequestId: 'request-1' });
      prisma.$queryRaw.mockResolvedValue([]);
      await expect(service.updateLocation('prov-1', point)).resolves.toMatchObject({ accepted: false });
      expect(realtimeGateway.emitProviderLocation).not.toHaveBeenCalled();
    });

    it('puts a provider back online when their phone went quiet and its location returns', async () => {
      const online = jest.spyOn(service, 'setAvailability').mockResolvedValue({} as never);
      const point = { lat: 9.1, lng: 7.1, accuracy: 10, recordedAt: new Date().toISOString() };
      prisma.$queryRaw.mockResolvedValue([{ recorded_at: new Date() }]);
      prisma.providerProfile.findUnique.mockResolvedValue({ userId: 'prov-1', currentRequestId: null, autoOfflineAt: new Date() });
      await service.updateLocation('prov-1', point);
      await service.updateLocationBatch('prov-1', [point]);
      expect(online.mock.calls).toEqual([['prov-1', ProviderAvailability.ONLINE], ['prov-1', ProviderAvailability.ONLINE]]);

      // A provider who went offline themselves stays offline, whatever their phone still sends.
      online.mockClear();
      prisma.providerProfile.findUnique.mockResolvedValue({ userId: 'prov-1', currentRequestId: null, autoOfflineAt: null });
      await service.updateLocation('prov-1', point);
      expect(online).not.toHaveBeenCalled();
    });

    it('rejects a buffer larger than 200 points', async () => {
      const points = Array.from({ length: 201 }, (_, index) => ({ lat: 9, lng: 7, accuracy: 10, recordedAt: new Date(Date.now() - index).toISOString() }));
      await expect(service.updateLocationBatch('prov-1', points)).rejects.toThrow(BadRequestException);
    });

    it('accepts an iPhone standing still, which reports heading and speed as -1', async () => {
      const point = { lat: 9.03, lng: 7.47, accuracy: 10, heading: -1, speed: -1, recordedAt: new Date().toISOString() };
      const single = locationUpdateSchema.parse(point);
      expect(single.heading).toBeUndefined();
      expect(single.speed).toBeUndefined();
      expect(locationUpdateSchema.parse({ ...point, heading: 0, speed: 3 })).toMatchObject({ heading: 0, speed: 3 });
      expect(locationUpdateSchema.safeParse({ ...point, heading: 361 }).success).toBe(false);

      prisma.providerProfile.findUnique.mockResolvedValue({ userId: 'prov-1', currentRequestId: null });
      prisma.$queryRaw.mockResolvedValueOnce([{ recorded_at: new Date() }]);
      await expect(service.updateLocationBatch('prov-1', [point as never])).resolves.toMatchObject({ accepted: 1, latestAccepted: true });
      // Stored as unknown, never as a real -1 reading.
      expect(prisma.$queryRaw.mock.calls.at(-1)).not.toContain(-1);
    });
  });
});
