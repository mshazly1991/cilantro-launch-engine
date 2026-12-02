import { cookies } from "next/headers";
import { listUsers } from "@/lib/data/store";
import type { User } from "@/lib/types";

export const VIEW_AS_COOKIE = "viewAs";

/** MVP: the "Viewing as" switcher stands in for real login. */
export async function getCurrentUser(): Promise<User> {
  const id = (await cookies()).get(VIEW_AS_COOKIE)?.value;
  const users = listUsers();
  return users.find((u) => u.id === id) ?? users[0];
}
