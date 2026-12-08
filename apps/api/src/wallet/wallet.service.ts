import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { LedgerEntryType, PayoutStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class WalletService implements OnModuleInit, OnModuleDestroy {
  private reminderTimer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService, @Optional() private readonly notifications?: NotificationsService) {}
  /** Outstanding cash commission at which offers pause. Default ₦15,000 (client, 8 Dec 2026). */
  static commissionLimitKobo() {
    const raw = process.env.CASH_COMMISSION_LIMIT_KOBO ?? '1500000';
    return /^\d+$/.test(raw) ? BigInt(raw) : 1_500_000n;
  }
  /** What a provider writes in the transfer narration, so Finance can tell whose money arrived. */
  static transferReference(providerId: string) {
    return `RA-${providerId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  }
  /** RoadAid's account for commission transfers, from env; null until the client supplies it. */
  static settlementAccount() {
    const bankName = process.env.COMMISSION_BANK_NAME?.trim();
    const accountNumber = process.env.COMMISSION_ACCOUNT_NUMBER?.trim();
    const accountName = process.env.COMMISSION_ACCOUNT_NAME?.trim();
    return bankName && accountNumber && accountName ? { bankName, accountNumber, accountName } : null;
  }
  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.reminderTimer = setInterval(() => void this.sendCommissionReminders(), 6 * 60 * 60 * 1000);
    void this.sendCommissionReminders();
  }
  onModuleDestroy() { if (this.reminderTimer) clearInterval(this.reminderTimer); }
  async commissionPolicy(providerId: string, db: any = this.prisma) {
    const [row] = await db.$queryRaw<Array<{ due: bigint }>>`
      SELECT GREATEST(0, -COALESCE(SUM(amount_kobo), 0))::bigint AS due FROM ledger_entries
      WHERE provider_id=${providerId}::uuid AND (type='PLATFORM_COMMISSION' OR (type='ADJUSTMENT' AND description LIKE 'Cash commission settlement%'))`;
    const dueKobo = row?.due ?? 0n;
    const limitKobo = WalletService.commissionLimitKobo();
    return { dueKobo, limitKobo, remainingKobo: dueKobo >= limitKobo ? 0n : limitKobo - dueKobo, blocked: dueKobo >= limitKobo };
  }
  async balance(providerId: string, db: any = this.prisma) {
    const [row] = await db.$queryRaw<Array<{ balance: bigint }>>`SELECT COALESCE(SUM(amount_kobo), 0)::bigint AS balance FROM ledger_entries WHERE provider_id=${providerId}::uuid AND type IN ('PROVIDER_EARNING','PLATFORM_COMMISSION','PAYOUT','ADJUSTMENT')`;
    return row?.balance || 0n;
  }
  async wallet(providerId: string) {
    const [balanceKobo, entries, commissionRows, cashCommissions] = await Promise.all([
      this.balance(providerId),
      this.prisma.ledgerEntry.findMany({ where: { providerId, type: { in: [LedgerEntryType.PROVIDER_EARNING, LedgerEntryType.PLATFORM_COMMISSION, LedgerEntryType.PAYOUT, LedgerEntryType.ADJUSTMENT] } }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.prisma.$queryRaw<Array<{ amount: bigint }>>`
        SELECT COALESCE(SUM(amount_kobo), 0)::bigint AS amount
        FROM ledger_entries
        WHERE provider_id=${providerId}::uuid
          AND (type='PLATFORM_COMMISSION' OR (type='ADJUSTMENT' AND description LIKE 'Cash commission settlement%'))`,
      this.prisma.$queryRaw<Array<{ requestId: string; code: string; amountKobo: bigint }>>`
        SELECT le.request_id AS "requestId", sr.code, -SUM(le.amount_kobo)::bigint AS "amountKobo"
        FROM ledger_entries le
        JOIN service_requests sr ON sr.id=le.request_id
        WHERE le.provider_id=${providerId}::uuid
          AND (le.type='PLATFORM_COMMISSION' OR (le.type='ADJUSTMENT' AND le.description LIKE 'Cash commission settlement%'))
        GROUP BY le.request_id, sr.code
        HAVING SUM(le.amount_kobo) < 0
        ORDER BY MIN(le.created_at) ASC`,
    ]);
    const cashCommissionNet = commissionRows[0]?.amount ?? 0n;
    const policy = await this.commissionPolicy(providerId);
    return { balanceKobo, cashCommissionDueKobo: cashCommissionNet < 0n ? -cashCommissionNet : 0n, cashCommissionLimitKobo: policy.limitKobo, cashCommissionRemainingKobo: policy.remainingKobo, commissionBlocked: policy.blocked, cashCommissions, entries, transferReference: WalletService.transferReference(providerId), settlementAccount: WalletService.settlementAccount() };
  }

  /**
   * Finance records one bank transfer for a provider's cash commission. It is split across the unpaid jobs,
   * oldest first, as "Cash commission settlement" entries: the same entries the commission limit and the
   * wallet already read, so offers resume as soon as the debt falls below the limit. More than is owed is
   * refused; a part-payment leaves the rest owed on the newest job it reached.
   */
  async recordCommissionPayment(providerId: string, amountKobo: bigint, bankReference: string, adminId: string) {
    const reference = bankReference.trim();
    if (!reference || reference.length > 100) throw new BadRequestException({ code: 'BANK_REFERENCE_REQUIRED', message: 'Enter the bank transaction reference (up to 100 characters)' });
    if (amountKobo <= 0n) throw new BadRequestException({ code: 'INVALID_AMOUNT', message: 'The amount must be more than zero' });
    const before = await this.commissionPolicy(providerId);
    const result = await this.prisma.$transaction(async (tx) => {
      const [profile] = await tx.$queryRaw<Array<{ user_id: string }>>`SELECT user_id FROM provider_profiles WHERE user_id=${providerId}::uuid FOR UPDATE`;
      if (!profile) throw new NotFoundException({ code: 'PROVIDER_NOT_FOUND', message: 'Provider not found' });
      if (await tx.commissionPayment.findUnique({ where: { bankReference: reference } }))
        throw new ConflictException({ code: 'BANK_REFERENCE_USED', message: 'This bank reference has already been recorded' });
      const owed = await tx.$queryRaw<Array<{ requestId: string; code: string; amountKobo: bigint }>>`
        SELECT le.request_id AS "requestId", sr.code, -SUM(le.amount_kobo)::bigint AS "amountKobo"
        FROM ledger_entries le
        JOIN service_requests sr ON sr.id=le.request_id
        WHERE le.provider_id=${providerId}::uuid
          AND (le.type='PLATFORM_COMMISSION' OR (le.type='ADJUSTMENT' AND le.description LIKE 'Cash commission settlement%'))
        GROUP BY le.request_id, sr.code
        HAVING SUM(le.amount_kobo) < 0
        ORDER BY MIN(le.created_at) ASC`;
      const dueKobo = owed.reduce((sum, row) => sum + row.amountKobo, 0n);
      if (dueKobo === 0n) throw new BadRequestException({ code: 'NOTHING_OWED', message: 'This provider owes no cash commission' });
      if (amountKobo > dueKobo)
        throw new BadRequestException({ code: 'OVERPAYMENT', message: `That is more than the ${dueKobo} kobo owed. Record at most the amount owed and refund the difference.`, details: { dueKobo: dueKobo.toString(), extraKobo: (amountKobo - dueKobo).toString() } });
      const payment = await tx.commissionPayment.create({ data: { providerId, amountKobo, bankReference: reference, recordedBy: adminId } });
      let left = amountKobo;
      const settled: Array<{ requestId: string; code: string; amountKobo: bigint }> = [];
      for (const row of owed) {
        if (left === 0n) break;
        const part = left < row.amountKobo ? left : row.amountKobo;
        await tx.ledgerEntry.create({ data: { type: LedgerEntryType.ADJUSTMENT, requestId: row.requestId, providerId, amountKobo: part, description: `Cash commission settlement for ${row.code} (bank transfer ${reference})`, createdBy: adminId } });
        await tx.requestEvent.create({ data: { requestId: row.requestId, type: 'COMMISSION_SETTLED', actorType: 'ADMIN', actorId: adminId, payload: { method: 'BANK_TRANSFER', bankReference: reference, amountKobo: part.toString() } } });
        settled.push({ requestId: row.requestId, code: row.code, amountKobo: part });
        left -= part;
      }
      await tx.providerProfile.update({ where: { userId: providerId }, data: { walletBalanceKobo: { increment: amountKobo } } });
      return { payment, settled, remainingDueKobo: dueKobo - amountKobo };
    });
    const after = await this.commissionPolicy(providerId);
    await this.notifications?.send(providerId, {
      title: 'Commission payment received',
      body: after.dueKobo === 0n ? 'Thank you. You owe no cash commission now.' : before.blocked && !after.blocked ? 'Thank you. You can go online again.' : 'Thank you. Your balance has been updated.',
      data: { type: 'COMMISSION_PAYMENT_RECORDED', amountKobo: amountKobo.toString(), dueKobo: after.dueKobo.toString() },
    }).catch(() => undefined);
    return { ...result, unblocked: before.blocked && !after.blocked };
  }

  /** Providers who owe cash commission, largest first, and the latest recorded transfers. */
  async commissionOverview() {
    const [owing, payments] = await Promise.all([
      this.prisma.$queryRaw<Array<{ providerId: string; fullName: string | null; businessName: string | null; phone: string; dueKobo: bigint; jobs: bigint; oldestAt: Date }>>`
        SELECT le.provider_id AS "providerId", u.full_name AS "fullName", pp.business_name AS "businessName", u.phone,
               GREATEST(0, -SUM(le.amount_kobo))::bigint AS "dueKobo",
               COUNT(DISTINCT le.request_id) FILTER (WHERE le.type='PLATFORM_COMMISSION')::bigint AS jobs,
               MIN(le.created_at) AS "oldestAt"
        FROM ledger_entries le
        JOIN users u ON u.id=le.provider_id
        LEFT JOIN provider_profiles pp ON pp.user_id=le.provider_id
        WHERE le.provider_id IS NOT NULL AND (le.type='PLATFORM_COMMISSION' OR (le.type='ADJUSTMENT' AND le.description LIKE 'Cash commission settlement%'))
        GROUP BY le.provider_id, u.full_name, pp.business_name, u.phone
        HAVING SUM(le.amount_kobo) < 0
        ORDER BY -SUM(le.amount_kobo) DESC`,
      this.prisma.commissionPayment.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
    ]);
    const limitKobo = WalletService.commissionLimitKobo();
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: payments.map((p) => p.providerId) } }, select: { id: true, fullName: true, phone: true, providerProfile: { select: { businessName: true } } } })).map((u) => [u.id, u]));
    return {
      limitKobo,
      owing: owing.map((row) => ({ ...row, jobs: Number(row.jobs), transferReference: WalletService.transferReference(row.providerId), blocked: row.dueKobo >= limitKobo })),
      payments: payments.map((payment) => {
        const user = names.get(payment.providerId);
        return { ...payment, providerName: user?.providerProfile?.businessName || user?.fullName || user?.phone || 'Deleted account', transferReference: WalletService.transferReference(payment.providerId) };
      }),
    };
  }
  private async sendCommissionReminders() {
    if (!this.notifications) return;
    const limit = WalletService.commissionLimitKobo();
    const providers = await this.prisma.$queryRaw<Array<{ providerId: string; dueKobo: bigint }>>`
      SELECT provider_id AS "providerId", GREATEST(0, -SUM(amount_kobo))::bigint AS "dueKobo"
      FROM ledger_entries WHERE provider_id IS NOT NULL AND (type='PLATFORM_COMMISSION' OR (type='ADJUSTMENT' AND description LIKE 'Cash commission settlement%'))
      GROUP BY provider_id HAVING SUM(amount_kobo) < 0`;
    for (const provider of providers) {
      const recent = await this.prisma.notification.count({ where: { userId: provider.providerId, data: { path: ['type'], equals: 'COMMISSION_REPAYMENT_DUE' }, createdAt: { gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } } });
      if (recent) continue;
      await this.notifications.send(provider.providerId, { title: provider.dueKobo >= limit ? 'Commission repayment required' : 'Cash commission reminder', body: provider.dueKobo >= limit ? 'You have reached your cash commission limit. Transfer the commission you owe to go online again.' : 'You have unpaid cash commission. Open Earnings for RoadAid’s bank details and your transfer reference.', data: { type: 'COMMISSION_REPAYMENT_DUE', dueKobo: provider.dueKobo.toString(), limitKobo: limit.toString() }, priority: 'high' });
    }
  }
  async earnings(providerId: string) {
    const entries = await this.prisma.ledgerEntry.findMany({ where: { providerId, type: LedgerEntryType.PROVIDER_EARNING }, orderBy: { createdAt: 'desc' }, take: 100 });
    return { totalKobo: entries.reduce((sum, entry) => sum + entry.amountKobo, 0n), entries };
  }
  async setBankAccount(providerId: string, data: { bankName: string; accountNumber: string; accountName: string }) {
    if (!/^\d{10}$/.test(data.accountNumber)) throw new BadRequestException({ code: 'INVALID_ACCOUNT_NUMBER', message: 'Account number must contain exactly 10 digits' });
    await this.prisma.providerProfile.findUniqueOrThrow({ where: { userId: providerId } });
    const existing = await this.prisma.providerBankAccount.findFirst({ where: { providerId } });
    return existing ? this.prisma.providerBankAccount.update({ where: { id: existing.id }, data }) : this.prisma.providerBankAccount.create({ data: { providerId, ...data } });
  }
  async requestPayout(providerId: string, amountKobo: bigint) {
    if (amountKobo <= 0n) throw new BadRequestException({ code: 'INVALID_PAYOUT_AMOUNT', message: 'Payout amount must be positive' });
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT user_id FROM provider_profiles WHERE user_id=${providerId}::uuid FOR UPDATE`;
      if (await tx.payoutRequest.findFirst({ where: { providerId, status: PayoutStatus.REQUESTED } })) throw new ConflictException({ code: 'PAYOUT_ALREADY_REQUESTED', message: 'A payout request is already awaiting review' });
      const account = await tx.providerBankAccount.findFirst({ where: { providerId }, orderBy: { updatedAt: 'desc' } });
      if (!account) throw new BadRequestException({ code: 'BANK_ACCOUNT_REQUIRED', message: 'Add a bank account before requesting a payout' });
      if (amountKobo > await this.balance(providerId, tx)) throw new BadRequestException({ code: 'INSUFFICIENT_WALLET_BALANCE', message: 'Payout exceeds the available wallet balance' });
      return tx.payoutRequest.create({ data: { providerId, amountKobo, bankName: account.bankName, accountNumber: account.accountNumber, accountName: account.accountName } });
    });
  }
  payouts(providerId: string) { return this.prisma.payoutRequest.findMany({ where: { providerId }, orderBy: { requestedAt: 'desc' } }); }
  async markPaid(id: string, adminId: string, reference: string) {
    if (!reference.trim()) throw new BadRequestException({ code: 'PAYOUT_REFERENCE_REQUIRED', message: 'Bank transfer reference is required' });
    return this.prisma.$transaction(async (tx) => {
      const [payout] = await tx.$queryRaw<Array<{ provider_id: string; amount_kobo: bigint; status: PayoutStatus }>>`SELECT provider_id, amount_kobo, status FROM payout_requests WHERE id=${id}::uuid FOR UPDATE`;
      if (!payout) throw new NotFoundException({ code: 'PAYOUT_NOT_FOUND', message: 'Payout request not found' });
      if (payout.status !== PayoutStatus.APPROVED) throw new BadRequestException({ code: 'PAYOUT_NOT_APPROVED', message: 'Only an approved payout can be marked paid' });
      await tx.ledgerEntry.create({ data: { type: LedgerEntryType.PAYOUT, providerId: payout.provider_id, amountKobo: -payout.amount_kobo, description: `Payout ${reference}`, createdBy: adminId } });
      return tx.payoutRequest.update({ where: { id }, data: { status: PayoutStatus.PAID, paidReference: reference, reviewedBy: adminId, reviewedAt: new Date() } });
    });
  }
}
