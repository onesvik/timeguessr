import type { NextApiRequest, NextApiResponse } from "next";

/** ADMIN_PIN is optional; without it anyone on the network can host. */
export function pinOk(pin: unknown): boolean {
  const expected = process.env.ADMIN_PIN;
  return !expected || pin === expected;
}

/** Rejects host-only API calls without the right PIN. Returns false when it has already replied. */
export function requireHost(req: NextApiRequest, res: NextApiResponse): boolean {
  if (pinOk(req.headers["x-admin-pin"])) return true;
  res.status(401).json({ error: "Feil PIN" });
  return false;
}
