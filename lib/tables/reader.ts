import { auth } from "@/auth";

/** For /api/tables: the signed-in reader's role ("" without one), or null when not signed in. */
export const readerRole = async (): Promise<string | null> => {
  const user = (await auth())?.user;
  return user ? (user.role ?? "") : null;
};
