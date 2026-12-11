import { INestApplication, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AdminRole, Role, WAITLIST_CITIES } from '@roadaid/shared';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AdminWaitlistController, PublicWaitlistController } from '../src/waitlist/waitlist.controller';
import { WAITLIST_THANKS, WaitlistService } from '../src/waitlist/waitlist.service';

describe('Website waitlist (client, 11 Dec 2026)', () => {
  const prisma = {
    waitlistEntry: { createMany: jest.fn(), groupBy: jest.fn(), findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn(), delete: jest.fn() },
  };
  const audit = { log: jest.fn() };
  const service = new WaitlistService(prisma as never, audit as never);
  beforeEach(() => jest.clearAllMocks());

  it('stores the number once per city and answers the same whether or not it was already listed', async () => {
    prisma.waitlistEntry.createMany.mockResolvedValue({ count: 0 });
    await expect(service.join({ phone: '+2348031234567', city: 'Lagos' })).resolves.toEqual(WAITLIST_THANKS);
    expect(prisma.waitlistEntry.createMany).toHaveBeenCalledWith({ data: [{ phone: '+2348031234567', city: 'Lagos' }], skipDuplicates: true });
  });

  it('quietly drops sign-ups that filled the hidden bot field', async () => {
    await expect(service.join({ phone: '+2348031234567', city: 'Kano', website: 'http://spam.example' })).resolves.toEqual(WAITLIST_THANKS);
    expect(prisma.waitlistEntry.createMany).not.toHaveBeenCalled();
  });

  it('lists a count for every city, zero included, and ignores an unknown city filter', async () => {
    prisma.waitlistEntry.groupBy.mockResolvedValue([{ city: 'Lagos', _count: { _all: 3 } }]);
    prisma.waitlistEntry.findMany.mockResolvedValue([]);
    prisma.waitlistEntry.count.mockResolvedValue(3);
    const result = await service.list('Atlantis');
    expect(result.counts).toHaveLength(WAITLIST_CITIES.length);
    expect(result.counts.find((row) => row.city === 'Lagos')?.count).toBe(3);
    expect(result.counts.find((row) => row.city === 'Kano')?.count).toBe(0);
    expect(prisma.waitlistEntry.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
    await service.list('Enugu');
    expect(prisma.waitlistEntry.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { city: 'Enugu' } }));
  });

  it('audits a removal and refuses an entry that is already gone', async () => {
    prisma.waitlistEntry.findUnique.mockResolvedValueOnce({ id: 'e-1', city: 'Ibadan' });
    await service.remove('e-1', { id: 'admin-1', role: AdminRole.OPERATIONS, ip: '1.2.3.4' });
    expect(prisma.waitlistEntry.delete).toHaveBeenCalledWith({ where: { id: 'e-1' } });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'WAITLIST_ENTRY_DELETED', entityId: 'e-1', before: { city: 'Ibadan' } }));
    prisma.waitlistEntry.findUnique.mockResolvedValueOnce(null);
    await expect(service.remove('e-2', { id: 'admin-1', role: AdminRole.OPERATIONS })).rejects.toThrow(NotFoundException);
  });

  it('lets only SUPER_ADMIN and OPERATIONS admins read or delete the waitlist', () => {
    expect(Reflect.getMetadata('roles', AdminWaitlistController)).toEqual([Role.ADMIN]);
    expect(Reflect.getMetadata('admin_roles', AdminWaitlistController)).toEqual([AdminRole.SUPER_ADMIN, AdminRole.OPERATIONS]);
  });

  describe('POST /public/waitlist', () => {
    let app: INestApplication;
    const join = jest.fn().mockResolvedValue(WAITLIST_THANKS);
    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({ controllers: [PublicWaitlistController], providers: [{ provide: WaitlistService, useValue: { join } }] }).compile();
      app = moduleRef.createNestApplication();
      app.useGlobalFilters(new HttpExceptionFilter());
      await app.init();
    });
    afterAll(async () => app.close());

    it('accepts a locally typed number and stores it as +234', async () => {
      await request(app.getHttpServer()).post('/public/waitlist').send({ phone: '0803 123 4567', city: 'Port Harcourt' }).expect(200);
      expect(join).toHaveBeenCalledWith({ phone: '+2348031234567', city: 'Port Harcourt' });
    });

    it('refuses numbers that are not Nigerian mobiles and cities not on the list', async () => {
      await request(app.getHttpServer()).post('/public/waitlist').send({ phone: '+447911123456', city: 'Lagos' }).expect(400);
      await request(app.getHttpServer()).post('/public/waitlist').send({ phone: '08031234567', city: 'Abuja' }).expect(400);
      expect(join).not.toHaveBeenCalled();
    });
  });
});
