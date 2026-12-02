"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Role, TeamMember } from "@/lib/types";

const PASSWORD_MIN = 10;
const ROLE_LABEL: Record<Role, string> = { OWNER: "Owner", ADMIN: "Admin", AGENT: "Agent" };
const ROLE_HELP = "Agents see unassigned chats and their own. Admins see everything and can add agents.";

type Me = { id: string; name: string; email: string; role: Role };

/** Readable temporary password, e.g. "cuci-7k3m-q9tx". Staff change it in My account. */
function tempPassword() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const pick = (n: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (v) => chars[v % chars.length]).join("");
  return `cuci-${pick(4)}-${pick(4)}`;
}

export function TeamView() {
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/api/me") });
  const manager = me?.role === "OWNER" || me?.role === "ADMIN";

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <h1 className="mb-1 text-lg font-semibold">Team</h1>
      <p className="mb-4 text-sm text-cocoa-soft">{ROLE_HELP}</p>
      {me && manager && <Staff me={me} />}
      {me && <MyAccount me={me} />}
    </div>
  );
}

function Staff({ me }: { me: Me }) {
  const qc = useQueryClient();
  const { data: users } = useQuery({ queryKey: ["users", "all"], queryFn: () => api<TeamMember[]>("/api/users?all=1") });
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState<{ email: string; password: string } | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["users"] });
    qc.invalidateQueries({ queryKey: ["conversations"] });
  };
  const patch = useMutation({
    mutationFn: ({ id, ...b }: { id: string } & Partial<{ name: string; role: Role; isActive: boolean; password: string }>) =>
      api<TeamMember>(`/api/users/${id}`, { method: "PATCH", json: b }),
    onSuccess: refresh,
  });

  const canManage = (u: TeamMember) => u.id !== me.id && (me.role === "OWNER" || u.role === "AGENT");

  return (
    <section className="mb-8">
      <div className="mb-2 flex items-center">
        <h2 className="font-semibold">Staff</h2>
        {!adding && <button className="btn-primary ml-auto" onClick={() => setAdding(true)}>+ Add staff</button>}
      </div>

      {shown && (
        <div className="mb-3 rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-900">
          Send these to the staff member privately (not in a group chat). They can change the password under <b>My account</b>.
          <div className="mt-2 font-mono">
            hub.cucinow.co · {shown.email} · {shown.password}
          </div>
          <button className="btn mt-2" onClick={() => setShown(null)}>Done</button>
        </div>
      )}

      {adding && (
        <AddStaff
          me={me}
          onCancel={() => setAdding(false)}
          onAdded={(email, password) => {
            setAdding(false);
            setShown({ email, password });
            refresh();
          }}
        />
      )}
      {patch.error && <p className="mb-2 text-sm text-red-600">{(patch.error as Error).message}</p>}

      <ul className="space-y-2">
        {users?.map((u) => (
          <li key={u.id} className={`flex flex-wrap items-center gap-2 rounded-xl border border-cocoa/10 bg-white p-3 ${u.isActive ? "" : "opacity-60"}`}>
            <span className="grid size-9 place-items-center rounded-full bg-sun text-sm font-semibold">{u.name.slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0">
              <div className="font-medium">
                {u.name} {u.id === me.id && <span className="text-xs text-cocoa-soft">(you)</span>}
              </div>
              <div className="truncate text-xs text-cocoa-soft">{u.email}</div>
            </div>
            {!u.isActive && <span className="rounded bg-cream-dark px-1.5 py-0.5 text-xs">Deactivated</span>}

            <div className="ml-auto flex flex-wrap items-center gap-2">
              {canManage(u) && me.role === "OWNER" && u.isActive ? (
                <select
                  className="input w-auto"
                  value={u.role}
                  aria-label={`Role for ${u.name}`}
                  onChange={(e) => patch.mutate({ id: u.id, role: e.target.value as Role })}
                >
                  <option value="AGENT">Agent</option>
                  <option value="ADMIN">Admin</option>
                </select>
              ) : (
                <span className="rounded bg-cream px-1.5 py-0.5 text-xs font-medium">{ROLE_LABEL[u.role]}</span>
              )}
              {canManage(u) && u.isActive && (
                <>
                  <button
                    className="btn"
                    onClick={() => {
                      if (!confirm(`Give ${u.name} a new temporary password?`)) return;
                      const password = tempPassword();
                      patch.mutate({ id: u.id, password }, { onSuccess: () => setShown({ email: u.email, password }) });
                    }}
                  >
                    Reset password
                  </button>
                  <button
                    className="btn"
                    onClick={() =>
                      confirm(`Deactivate ${u.name}? They can't log in any more, and their open chats go back to Unassigned. Their history stays.`) &&
                      patch.mutate({ id: u.id, isActive: false })
                    }
                  >
                    Deactivate
                  </button>
                </>
              )}
              {canManage(u) && !u.isActive && (
                <button className="btn" onClick={() => patch.mutate({ id: u.id, isActive: true })}>Reactivate</button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AddStaff({ me, onCancel, onAdded }: { me: Me; onCancel: () => void; onAdded: (email: string, password: string) => void }) {
  const [f, setF] = useState(() => ({ name: "", email: "", role: "AGENT" as Role, password: tempPassword() }));
  const add = useMutation({
    mutationFn: () => api("/api/users", { method: "POST", json: f }),
    onSuccess: () => onAdded(f.email.trim().toLowerCase(), f.password),
  });

  return (
    <form
      className="mb-4 grid gap-3 rounded-xl border border-cocoa/10 bg-white p-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate();
      }}
    >
      <label className="text-sm">
        Name
        <input className="input mt-1" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} required autoFocus />
      </label>
      <label className="text-sm">
        Email (used to log in)
        <input className="input mt-1" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
      </label>
      <label className="text-sm">
        Role
        <select className="input mt-1" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
          <option value="AGENT">Agent</option>
          {me.role === "OWNER" && <option value="ADMIN">Admin</option>}
        </select>
      </label>
      <label className="text-sm">
        Temporary password
        <div className="mt-1 flex gap-2">
          <input
            className="input font-mono"
            value={f.password}
            onChange={(e) => setF({ ...f, password: e.target.value })}
            minLength={PASSWORD_MIN}
            required
          />
          <button type="button" className="btn" onClick={() => setF({ ...f, password: tempPassword() })} title="New random password">↻</button>
        </div>
      </label>
      {add.error && <p className="text-sm text-red-600 sm:col-span-2">{(add.error as Error).message}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn-primary" disabled={add.isPending}>Add staff</button>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function MyAccount({ me }: { me: Me }) {
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const [done, setDone] = useState(false);
  const change = useMutation({
    mutationFn: () => api("/api/me/password", { method: "POST", json: { current: f.current, next: f.next } }),
    onSuccess: () => {
      setF({ current: "", next: "", confirm: "" });
      setDone(true);
    },
  });
  const mismatch = f.confirm.length > 0 && f.next !== f.confirm;

  return (
    <section>
      <h2 className="mb-2 font-semibold">My account</h2>
      <form
        className="grid max-w-md gap-3 rounded-xl border border-cocoa/10 bg-white p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!mismatch) change.mutate();
        }}
      >
        <p className="text-sm text-cocoa-soft">
          {me.name} · {me.email} · {ROLE_LABEL[me.role]}
        </p>
        <label className="text-sm">
          Current password
          <input className="input mt-1" type="password" autoComplete="current-password" value={f.current}
            onChange={(e) => { setF({ ...f, current: e.target.value }); setDone(false); }} required />
        </label>
        <label className="text-sm">
          New password (at least {PASSWORD_MIN} characters)
          <input className="input mt-1" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} value={f.next}
            onChange={(e) => { setF({ ...f, next: e.target.value }); setDone(false); }} required />
        </label>
        <label className="text-sm">
          Repeat new password
          <input className="input mt-1" type="password" autoComplete="new-password" value={f.confirm}
            onChange={(e) => setF({ ...f, confirm: e.target.value })} required />
        </label>
        {mismatch && <p className="text-sm text-red-600">The new passwords don&apos;t match.</p>}
        {change.error && <p className="text-sm text-red-600">{(change.error as Error).message}</p>}
        {done && <p className="text-sm text-green-700">✓ Password changed.</p>}
        <button className="btn-primary justify-self-start" disabled={change.isPending || mismatch}>Change password</button>
      </form>
    </section>
  );
}
