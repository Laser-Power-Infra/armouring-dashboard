// The signed-in user with their Factory rights, for server actions and pages.
import { auth } from "@/auth";
import { rightsOf, type Right } from "./rights.ts";

export type FactoryMe = { email: string; admin: boolean; rights: Right[]; can: (r: Right) => boolean };

export async function factoryMe(): Promise<FactoryMe | null> {
  const user = (await auth())?.user;
  if (!user?.email) return null;
  const rights = rightsOf(user);
  return { email: user.email, admin: user.role === "admin", rights, can: (r) => rights.includes(r) };
}
