import { PrismaClient, ApprovalStatus, OnboardingStatus, ProviderAvailability, Role, ServiceType, UserStatus } from '@prisma/client';
import { io, Socket } from 'socket.io-client';

const prisma = new PrismaClient();
const api = (process.env.E2E_API_URL || 'http://127.0.0.1:3000/v1').replace(/\/$/, '');
const socketUrl = api.replace(/\/v1$/, '');
const otp = process.env.OTP_DEV_FIXED_CODE || '123456';
const suffix = String(Date.now()).slice(-8);
const customerPhone = `+23481${suffix}`;
const services = [ServiceType.FUEL, ServiceType.TOWING, ServiceType.LOCKOUT];
const providerPhones = [...services.map((_, index) => `+23482${suffix.slice(0, 7)}${index}`), `+23482${suffix.slice(0, 7)}9`];
const createdUserIds: string[] = [];
const openSockets: Socket[] = [];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function http<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const response = await fetch(`${api}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${options.method || 'GET'} ${path} failed (${response.status}): ${body.message || JSON.stringify(body)}`);
  return body as T;
}

async function loginPhone(phone: string) {
  await http('/auth/otp/request', { method: 'POST', body: JSON.stringify({ phone }) });
  return http<{ accessToken: string; user: { id: string } }>('/auth/otp/verify', { method: 'POST', body: JSON.stringify({ phone, code: otp }) });
}

async function poll<T>(label: string, task: () => Promise<T>, ready: (value: T) => boolean, timeoutMs = 15_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await task();
    if (ready(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function details(service: ServiceType) {
  if (service === ServiceType.FUEL) return { fuelType: 'PETROL', litres: 5 };
  if (service === ServiceType.TOWING) return { destination: { lat: 9.0865, lng: 7.4086, address: 'E2E destination, Abuja' }, vehicleCondition: 'Does not start' };
  return { lockType: 'KEYS_INSIDE', notes: 'E2E locked vehicle' };
}

async function cleanup() {
  if (!createdUserIds.length) return;
  const requests = await prisma.serviceRequest.findMany({ where: { OR: [{ customerId: { in: createdUserIds } }, { providerId: { in: createdUserIds } }] }, select: { id: true } });
  const requestIds = requests.map(({ id }) => id);
  await prisma.$transaction(async (tx) => {
    await tx.ledgerEntry.deleteMany({ where: { OR: [{ requestId: { in: requestIds } }, { providerId: { in: createdUserIds } }] } });
    await tx.payment.deleteMany({ where: { requestId: { in: requestIds } } });
    await tx.providerLocationHistory.deleteMany({ where: { OR: [{ requestId: { in: requestIds } }, { providerId: { in: createdUserIds } }] } });
    await tx.dispatchOffer.deleteMany({ where: { requestId: { in: requestIds } } });
    await tx.requestEvent.deleteMany({ where: { requestId: { in: requestIds } } });
    await tx.serviceRequest.deleteMany({ where: { id: { in: requestIds } } });
    await tx.payoutRequest.deleteMany({ where: { providerId: { in: createdUserIds } } });
    await tx.providerBankAccount.deleteMany({ where: { providerId: { in: createdUserIds } } });
    await tx.providerLocation.deleteMany({ where: { providerId: { in: createdUserIds } } });
    await tx.providerDocument.deleteMany({ where: { providerId: { in: createdUserIds } } });
    await tx.providerService.deleteMany({ where: { providerId: { in: createdUserIds } } });
    await tx.providerProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
    await tx.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
    await tx.otpCode.deleteMany({ where: { phone: { in: [customerPhone, ...providerPhones] } } });
    await tx.user.deleteMany({ where: { id: { in: createdUserIds } } });
  });
}

async function onboardProvider(phone: string, service: ServiceType, lat: number) {
  const firstLogin = await loginPhone(phone); createdUserIds.push(firstLogin.user.id);
  await prisma.user.update({ where: { id: firstLogin.user.id }, data: { role: Role.PROVIDER, status: UserStatus.ACTIVE, fullName: `E2E ${service} Provider` } });
  await prisma.providerProfile.upsert({ where: { userId: firstLogin.user.id }, update: { onboardingStatus: OnboardingStatus.APPROVED, availability: ProviderAvailability.OFFLINE }, create: { userId: firstLogin.user.id, onboardingStatus: OnboardingStatus.APPROVED, availability: ProviderAvailability.OFFLINE, vehicleMake: 'Toyota', vehiclePlate: `E2E${phone.slice(-2)}` } });
  await prisma.providerService.upsert({ where: { providerId_serviceType: { providerId: firstLogin.user.id, serviceType: service } }, update: { status: ApprovalStatus.APPROVED }, create: { providerId: firstLogin.user.id, serviceType: service, status: ApprovalStatus.APPROVED, details: {} } });
  const provider = await loginPhone(phone);
  await postLocation(provider.accessToken, lat);
  await http('/provider/availability', { method: 'POST', body: JSON.stringify({ state: 'ONLINE' }) }, provider.accessToken);
  return { id: provider.user.id, token: provider.accessToken, service, lat };
}

async function postLocation(token: string, lat: number, lng = 7.3986) {
  await http('/provider/location', { method: 'POST', body: JSON.stringify({ lat, lng, accuracy: 8, recordedAt: new Date().toISOString() }) }, token);
  await sleep(1100); // server allows one location request per second per provider
}

async function awaitOffer(token: string, requestId: string) {
  const offers = await poll('dispatch offer', () => http<Array<{ id: string; requestId: string }>>('/provider/offers', {}, token), (value) => value.some((offer) => offer.requestId === requestId));
  return offers.find((item) => item.requestId === requestId)!;
}

function connect(token: string) {
  const socket: Socket = io(socketUrl, { auth: { token }, transports: ['websocket', 'polling'] });
  openSockets.push(socket);
  return new Promise<Socket>((resolve, reject) => { socket.once('connect', () => resolve(socket)); socket.once('connect_error', reject); });
}

async function main() {
  const health = await fetch(`${socketUrl}/health`); if (!health.ok) throw new Error(`API health check failed (${health.status})`);
  const customer = await loginPhone(customerPhone); createdUserIds.push(customer.user.id);
  const providers = [];
  for (let index = 0; index < services.length; index++) providers.push(await onboardProvider(providerPhones[index], services[index], 9.0765 + index * 0.001));
  // A second, farther fuel responder used to prove the cascade after a provider returns a job.
  const backup = await onboardProvider(providerPhones[3], ServiceType.FUEL, 9.0865);

  const socket = await connect(customer.accessToken);
  let realtimeUpdates = 0; socket.on('request.updated', () => realtimeUpdates++);
  const positions: Array<{ requestId: string; providerId: string; lat: number }> = [];
  socket.on('provider.location', (position) => positions.push(position));

  // 1. Default live flow for every service: dispatch → accept → en route with live tracking → PIN arrival → cash → complete.
  for (const provider of providers) {
    const created = await http<{ id: string; code: string; priceKobo: number; pickupPin: string; paymentMode: string }>('/requests', { method: 'POST', headers: { 'Idempotency-Key': `e2e-${provider.service}-${suffix}` }, body: JSON.stringify({ serviceType: provider.service, pickup: { lat: 9.0765, lng: 7.3986, address: 'E2E pickup, Abuja', note: 'Automated journey' }, details: details(provider.service) }) }, customer.accessToken);
    if (created.paymentMode !== 'CASH') throw new Error(`${provider.service}: expected the default cash payment mode`);
    socket.emit('join:request', { requestId: created.id });
    const offer = await awaitOffer(provider.token, created.id);
    await http(`/provider/offers/${offer.id}/accept`, { method: 'POST' }, provider.token);
    await http(`/provider/jobs/${created.id}/status`, { method: 'POST', body: JSON.stringify({ status: 'EN_ROUTE' }) }, provider.token);
    await postLocation(provider.token, provider.lat - 0.0005);
    await poll('live provider location on customer socket', async () => positions, (items) => items.some((item) => item.requestId === created.id && item.providerId === provider.id), 5000);
    const wrongPin = created.pickupPin === '0000' ? '1111' : '0000';
    const rejected = await http(`/provider/jobs/${created.id}/status`, { method: 'POST', body: JSON.stringify({ status: 'ARRIVED', pickupPin: wrongPin }) }, provider.token).then(() => false, () => true);
    if (!rejected) throw new Error(`${provider.service}: arrival accepted a wrong pickup PIN`);
    await http(`/provider/jobs/${created.id}/status`, { method: 'POST', body: JSON.stringify({ status: 'ARRIVED', pickupPin: created.pickupPin }) }, provider.token);
    await http(`/provider/jobs/${created.id}/status`, { method: 'POST', body: JSON.stringify({ status: 'IN_PROGRESS' }) }, provider.token);
    await http('/payments/cash/collect', { method: 'POST', body: JSON.stringify({ requestId: created.id }) }, provider.token);
    await http(`/provider/jobs/${created.id}/status`, { method: 'POST', body: JSON.stringify({ status: 'COMPLETED' }) }, provider.token);
    const completed = await http<{ status: string; paymentStatus: string }>('/requests/' + created.id, {}, customer.accessToken);
    if (completed.status !== 'COMPLETED' || completed.paymentStatus !== 'PAID') throw new Error(`${provider.service}: terminal state mismatch`);
    const stored = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: created.id } });
    const lockedFee = BigInt((stored.priceBreakdown as { platformFeeKobo: number }).platformFeeKobo);
    const entries = await prisma.ledgerEntry.findMany({ where: { requestId: created.id } });
    const paid = entries.find((entry) => entry.type === 'CUSTOMER_PAYMENT')?.amountKobo || 0n;
    const commission = entries.find((entry) => entry.type === 'PLATFORM_COMMISSION' && entry.providerId === provider.id)?.amountKobo || 0n;
    if (paid !== BigInt(created.priceKobo) || commission !== -lockedFee) throw new Error(`${provider.service}: cash ledger does not reconcile to the kobo`);
    if (!stored.arrivedAt || !stored.startedAt || !stored.completedAt || !stored.acceptedAt) throw new Error(`${provider.service}: lifecycle timestamps missing`);
    const profile = await prisma.providerProfile.findUniqueOrThrow({ where: { userId: provider.id } });
    if (profile.currentRequestId) throw new Error(`${provider.service}: provider was not released`);
    console.log(`PASS ${provider.service}: ${created.code}, ${paid} kobo cash, commission owed ${-commission}`);
  }

  // 2. Provider returns a long-running job: the request must cascade to the next responder, not escalate.
  const fuel = providers[0];
  for (const provider of [fuel, backup]) await postLocation(provider.token, provider.lat);
  const handBack = await http<{ id: string; code: string }>('/requests', { method: 'POST', body: JSON.stringify({ serviceType: ServiceType.FUEL, pickup: { lat: 9.0765, lng: 7.3986, address: 'E2E hand-back pickup, Abuja' }, details: details(ServiceType.FUEL) }) }, customer.accessToken);
  socket.emit('join:request', { requestId: handBack.id });
  const firstOffer = await awaitOffer(fuel.token, handBack.id);
  await http(`/provider/offers/${firstOffer.id}/accept`, { method: 'POST' }, fuel.token);
  await http(`/provider/jobs/${handBack.id}/status`, { method: 'POST', body: JSON.stringify({ status: 'EN_ROUTE' }) }, fuel.token);
  await prisma.serviceRequest.update({ where: { id: handBack.id }, data: { searchStartedAt: new Date(Date.now() - 30 * 60_000) } }); // en route for 30 minutes
  await http(`/provider/jobs/${handBack.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'E2E vehicle breakdown' }) }, fuel.token);
  const backupSocket = await connect(backup.token);
  const cancellations: Array<{ requestId: string; cancelledBy: string }> = [];
  backupSocket.on('job.cancelled', (payload) => cancellations.push(payload));
  const secondOffer = await awaitOffer(backup.token, handBack.id);
  const afterReturn = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: handBack.id } });
  if (afterReturn.status !== 'SEARCHING') throw new Error(`hand-back: expected SEARCHING, got ${afterReturn.status}`);
  const repeat = await http<Array<{ requestId: string }>>('/provider/offers', {}, fuel.token);
  if (repeat.some((offer) => offer.requestId === handBack.id)) throw new Error('hand-back: returning provider was offered the same job again');
  await http(`/provider/offers/${secondOffer.id}/accept`, { method: 'POST' }, backup.token);
  console.log(`PASS hand-back: ${handBack.code} cascaded to the next responder after a 30-minute trip`);

  // 3. Customer cancels while the responder is assigned: the responder is told immediately and released.
  await http(`/requests/${handBack.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'E2E customer fixed it' }) }, customer.accessToken);
  await poll('provider job.cancelled event', async () => cancellations, (items) => items.some((item) => item.requestId === handBack.id && item.cancelledBy === 'CUSTOMER'), 5000);
  const backupHistory = await http<Array<{ id: string; status: string; cancelledBy: string | null }>>('/provider/jobs', {}, backup.token);
  if (!backupHistory.some((job) => job.id === handBack.id && job.status === 'CANCELLED' && job.cancelledBy === 'CUSTOMER')) throw new Error('cancel: provider history does not explain the cancellation');
  const inbox = await http<Array<{ title: string }>>('/notifications', {}, backup.token);
  if (!inbox.some((item) => item.title === 'Job cancelled')) throw new Error('cancel: provider inbox has no cancellation notice');
  const released = await prisma.providerProfile.findUniqueOrThrow({ where: { userId: backup.id } });
  if (released.currentRequestId || released.availability !== ProviderAvailability.ONLINE) throw new Error('cancel: provider was not released');
  backupSocket.disconnect();
  console.log('PASS cancellation: assigned responder notified in realtime and inbox, then released');

  // 4. A socket with an invalid token is rejected instead of silently left anonymous.
  const rejectedSocket: Socket = io(socketUrl, { auth: { token: 'expired.invalid.token' }, transports: ['websocket'], reconnection: false });
  const authError = await new Promise<boolean>((resolve) => { rejectedSocket.once('auth.error', () => resolve(true)); setTimeout(() => resolve(false), 5000); });
  rejectedSocket.disconnect();
  if (!authError) throw new Error('socket: invalid token was not rejected');
  console.log('PASS realtime auth: expired socket token is rejected so clients reconnect with a fresh one');

  socket.disconnect();
  if (realtimeUpdates === 0) throw new Error('No realtime request update was observed');
  console.log(`PASS realtime: ${realtimeUpdates} request updates observed`);
  console.log('PASS journey: fuel, towing and lockout completed end to end with exact cash reconciliation');
}

main().catch((error) => { console.error(`FAIL journey: ${(error as Error).message}`); process.exitCode = 1; }).finally(async () => { openSockets.forEach((socket) => socket.disconnect()); await cleanup().catch((error) => console.error('Cleanup warning:', error)); await prisma.$disconnect(); });
