import os from "os";
import type { NextApiRequest, NextApiResponse } from "next";

/** What the host screen needs to show a join link that works from phones. */
export default function handler(_req: NextApiRequest, res: NextApiResponse) {
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((n) => n && n.family === "IPv4" && !n.internal)
    .map((n) => n!.address);
  res.json({ ips, pinRequired: Boolean(process.env.ADMIN_PIN) });
}
