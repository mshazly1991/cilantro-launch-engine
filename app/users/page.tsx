import { setUserRoleAction } from "@/app/actions";
import { listUsers } from "@/lib/data/store";
import { getCurrentUser } from "@/lib/session";
import { canManageUsers } from "@/lib/rules/permissions";
import { ROLE_LABEL } from "@/lib/labels";
import type { Role } from "@/lib/types";
import { Card, ghostButtonClass } from "@/components/ui";

export default async function UsersPage() {
  const user = await getCurrentUser();
  const admin = canManageUsers(user);
  const users = listUsers();

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-4xl">Users and Roles</h1>
        <p className="mt-1 text-muted">
          Each person holds one role. Only the Admin assigns roles, and the Admin never edits launch data. Every change is in the audit
          log.
        </p>
      </div>
      <Card>
        <ul className="divide-y divide-hairline">
          {users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <span className="font-semibold">{u.name}</span>
              {admin && u.id !== user.id ? (
                <form action={setUserRoleAction.bind(null, u.id)} className="flex items-center gap-2">
                  <select name="role" defaultValue={u.role} aria-label={`Role for ${u.name}`}>
                    {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </option>
                    ))}
                  </select>
                  <button className={ghostButtonClass}>Save</button>
                </form>
              ) : (
                <span className="rounded-full bg-cream px-3 py-1 text-[13px] font-semibold">{ROLE_LABEL[u.role]}</span>
              )}
            </li>
          ))}
        </ul>
        {!admin && <p className="mt-3 text-xs text-muted">Read only. Switch &ldquo;Viewing as&rdquo; to the Admin to change roles.</p>}
      </Card>
    </main>
  );
}
