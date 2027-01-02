"use client";

import { useState } from "react";

type Role = "SUPER_ADMIN" | "OPERATIONS" | "FINANCE";
export type AdminUser = { id: string; fullName?: string | null; email?: string | null; phone: string; adminRole: Role; status: string; lastLoginAt?: string | null; createdAt: string };

const ROLES: Array<{ id: Role; label: string; can: string }> = [
  { id: "OPERATIONS", label: "Operations", can: "Requests, responders, customers, support and settings" },
  { id: "FINANCE", label: "Finance", can: "Payments, payouts, commission and reports" },
  { id: "SUPER_ADMIN", label: "Super admin", can: "Everything, including who can use the portal" },
];
const roleLabel = (role: Role) => ROLES.find((item) => item.id === role)?.label ?? role;
const field = "mt-1 w-full h-12 lg:h-11 max-lg:text-base px-3 rounded-lg border border-[#C9CDD2] bg-white font-normal focus:outline-none focus:ring-2 focus:ring-[#191D23]";

/** Super admins add staff, change what they can see, reset passwords and turn access off or on. */
export function AdminUsers({ users, currentUserId, busy, onPost }: { users: AdminUser[]; currentUserId?: string; busy: boolean; onPost: (path: string, body?: object) => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", adminRole: "OPERATIONS" as Role, password: "" });
  const [resetFor, setResetFor] = useState<string>();
  const [newPassword, setNewPassword] = useState("");

  async function add(event: React.FormEvent) {
    event.preventDefault();
    await onPost("/admin/users", { ...form, phone: normalisePhone(form.phone) });
    setForm({ fullName: "", email: "", phone: "", adminRole: "OPERATIONS", password: "" });
    setAdding(false);
  }

  return (
    <section className="bg-white border border-[#DADDD8] rounded-2xl overflow-hidden">
      <div className="px-4 lg:px-5 py-4 border-b border-[#E3E5E1] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="hidden lg:block text-xl font-extrabold">Admin users</h2>
          <p className="text-sm text-slate-600 mt-0.5">People who can sign in to this portal. Turning access off signs them out straight away.</p>
        </div>
        {!adding ? <button onClick={() => setAdding(true)} className="max-lg:w-full h-12 lg:h-11 px-4 rounded-xl bg-[#191D23] text-white font-bold">Add admin</button> : null}
      </div>

      {adding ? (
        <form onSubmit={add} className="px-4 lg:px-5 py-4 border-b border-[#E3E5E1] bg-[#F9FAF8] grid sm:grid-cols-2 gap-3">
          <label className="text-sm font-bold">Full name<input required className={field} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></label>
          <label className="text-sm font-bold">Work email<input required type="email" className={field} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label className="text-sm font-bold">Phone number<input required inputMode="tel" placeholder="0803 000 0000" className={field} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          <label className="text-sm font-bold">Temporary password<input required minLength={10} type="text" autoComplete="new-password" className={field} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><span className="block text-xs font-normal text-slate-600 mt-1">At least 10 characters. Share it with them privately.</span></label>
          <fieldset className="sm:col-span-2">
            <legend className="text-sm font-bold">What can they do?</legend>
            <div className="mt-1 grid sm:grid-cols-3 gap-2">
              {ROLES.map((role) => (
                <label key={role.id} className={`p-3 rounded-lg border cursor-pointer ${form.adminRole === role.id ? "border-[#191D23] bg-white" : "border-[#C9CDD2]"}`}>
                  <input type="radio" name="adminRole" className="sr-only" checked={form.adminRole === role.id} onChange={() => setForm({ ...form, adminRole: role.id })} />
                  <span className="block font-bold">{role.label}</span>
                  <span className="block text-xs text-slate-600 mt-0.5">{role.can}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="sm:col-span-2 flex gap-2">
            <button disabled={busy} className="max-lg:flex-1 h-12 lg:h-11 px-4 rounded-xl bg-[#191D23] text-white font-bold disabled:opacity-50">Add admin</button>
            <button type="button" onClick={() => setAdding(false)} className="h-12 lg:h-11 px-4 rounded-xl font-bold hover:bg-black/5">Cancel</button>
          </div>
        </form>
      ) : null}

      <div className="divide-y divide-[#E3E5E1]">
        {users.map((user) => {
          const self = user.id === currentUserId;
          const active = user.status === "ACTIVE";
          return (
            <div key={user.id} className="px-4 lg:px-5 py-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex-[1_1_180px] lg:flex-[1_1_220px] min-w-0">
                <p className="font-bold truncate">{user.fullName || user.email}{self ? <span className="font-normal text-slate-600"> (you)</span> : null}</p>
                <p className="text-sm text-slate-600 truncate">{user.email} · {user.phone}</p>
                <p className="text-xs text-slate-600 mt-0.5">{user.lastLoginAt ? `Last signed in ${new Date(user.lastLoginAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}` : "Has not signed in yet"}</p>
              </div>
              <label className="text-sm max-lg:order-2 max-lg:basis-full">
                <span className="sr-only">Role for {user.fullName || user.email}</span>
                <select disabled={self || busy} value={user.adminRole} onChange={(e) => void onPost(`/admin/users/${user.id}/role`, { adminRole: e.target.value })} className="h-12 lg:h-10 max-lg:w-full max-lg:text-base px-3 lg:px-2 rounded-xl lg:rounded-lg border border-[#C9CDD2] bg-white disabled:bg-[#EEF0EC]">
                  {ROLES.map((role) => <option key={role.id} value={role.id}>{role.label}</option>)}
                </select>
              </label>
              <span className={`max-lg:order-1 max-lg:self-start text-xs font-bold px-2.5 py-1 rounded-full ${active ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{active ? "Has access" : "Access off"}</span>
              {!self ? (
                <div className="max-lg:order-4 max-lg:basis-full flex gap-2 lg:gap-1">
                  <button disabled={busy} onClick={() => { setResetFor(resetFor === user.id ? undefined : user.id); setNewPassword(""); }} className="max-lg:flex-1 h-12 lg:h-10 px-2 lg:px-3 rounded-xl lg:rounded-lg max-lg:border border-[#A9AFB7] text-sm font-bold hover:bg-black/5">Reset password</button>
                  <button disabled={busy} onClick={() => void onPost(`/admin/users/${user.id}/${active ? "disable" : "enable"}`)} className={`max-lg:flex-1 h-12 lg:h-10 px-2 lg:px-3 rounded-xl lg:rounded-lg max-lg:border text-sm font-bold ${active ? "border-red-300 text-red-800 hover:bg-red-50" : "border-[#A9AFB7] hover:bg-black/5"}`}>{active ? "Turn off access" : "Turn on access"}</button>
                </div>
              ) : null}
              {resetFor === user.id ? (
                <form className="max-lg:order-5 basis-full flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void onPost(`/admin/users/${user.id}/password`, { password: newPassword }).then(() => setResetFor(undefined)); }}>
                  <label className="flex-[1_1_240px] text-sm font-bold">New temporary password<input autoFocus minLength={10} required type="text" autoComplete="new-password" className={field} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></label>
                  <button disabled={busy || newPassword.length < 10} className="self-end max-lg:w-full h-12 lg:h-11 px-4 rounded-xl bg-[#191D23] text-white font-bold disabled:opacity-40">Save password</button>
                </form>
              ) : null}
              <p className="max-lg:order-3 basis-full text-xs text-slate-600">{roleLabel(user.adminRole)}: {ROLES.find((role) => role.id === user.adminRole)?.can}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Accepts 0803…, 803… or +234… and returns +234…, the format the API stores. */
function normalisePhone(value: string) {
  const digits = value.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("234")) return `+${digits}`;
  if (digits.startsWith("0")) return `+234${digits.slice(1)}`;
  return `+234${digits}`;
}
