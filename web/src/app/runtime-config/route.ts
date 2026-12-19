// Public API / voice URLs for when the app is opened through a public link (written by scripts/start-all.ps1 -Share).
// Read on every request, so new tunnel URLs need no rebuild.
import { promises as fs } from "fs";
import path from "path";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const raw = await fs.readFile(path.join(process.cwd(), "..", "logs", "public-urls.json"), "utf-8");
    const j = JSON.parse(raw.replace(/^\uFEFF/, ""));
    return Response.json({ api: j.api || "", voice: j.voice || "" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ api: "", voice: "" }, { headers: { "Cache-Control": "no-store" } });
  }
}
