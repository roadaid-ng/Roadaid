import { label } from "./labels";

type Split = { jobs: number; paidKobo: number; fuelCostKobo: number; responderEarningsKobo: number; commissionKobo: number };
export type MoneyToday = Split & { services: Array<Split & { serviceType: string }> };

const naira = (kobo: number) => `₦${Math.trunc(kobo / 100).toLocaleString("en-NG")}`;
const jobs = (count: number) => `${count} ${count === 1 ? "job" : "jobs"}`;

/** What customers paid today and where it went: the fuel, the responders and RoadAid, in total and by service. */
export function MoneyTodayCard({ money }: { money: MoneyToday }) {
  return (
    <div className="mt-4 bg-white border border-[#DADDD8] rounded-2xl overflow-hidden">
      <div className="px-4 py-3.5 lg:p-5 border-b border-[#E3E5E1]">
        <h3 className="text-lg font-extrabold">Money today</h3>
        <p className="text-sm text-slate-600">Jobs customers paid for today. Only the commission belongs to RoadAid.</p>
      </div>
      <dl className="grid lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E3E5E1]">
        <Total name={`Customers paid (${jobs(money.jobs)})`} value={money.paidKobo} />
        <Total name="Fuel cost" value={money.fuelCostKobo} />
        <Total name="Responders earned" value={money.responderEarningsKobo} />
        <Total name="RoadAid commission" value={money.commissionKobo} strong />
      </dl>
      <div className="border-t border-[#E3E5E1]">
        <p className="px-4 lg:px-5 pt-3.5 text-sm font-bold text-slate-600">RoadAid commission by service</p>
        <ul className="divide-y divide-[#E3E5E1]">
          {money.services.map((service) => (
            <li key={service.serviceType} className="px-4 lg:px-5 py-3 flex items-center justify-between gap-4">
              <span className="min-w-0"><span className="font-bold">{label(service.serviceType)}</span><span className="block text-sm text-slate-600">{jobs(service.jobs)}{service.jobs ? ` · customers paid ${naira(service.paidKobo)}` : ""}</span></span>
              <span className="font-black tabular-nums shrink-0">{naira(service.commissionKobo)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Total({ name, value, strong }: { name: string; value: number; strong?: boolean }) {
  return (
    <div className={`px-4 py-3 lg:p-5 flex lg:block items-center justify-between gap-4 ${strong ? "bg-[#FFF6E5]" : ""}`}>
      <dt className="text-sm font-bold text-slate-600">{name}</dt>
      <dd className="text-lg lg:text-2xl lg:mt-1 font-black tabular-nums">{naira(value)}</dd>
    </div>
  );
}
