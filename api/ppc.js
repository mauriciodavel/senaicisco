import { db, ensureSchema } from "./_lib/db.js";
import { json, methodNotAllowed, fail } from "./_lib/http.js";

export default async function handler(req, res) {
  try {
    if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);
    await ensureSchema();
    const [rows] = await db().execute(
      "SELECT ppc_name,ppc_type,ppc_data FROM mind_maps WHERE id=? LIMIT 1",
      [String(req.query.id || "")],
    );
    if (!rows[0]?.ppc_data)
      return json(res, 404, { error: "PPC não encontrado." });
    const name = String(rows[0].ppc_name || "ppc.pdf").replace(/["\r\n]/g, "");
    res
      .status(200)
      .setHeader("Content-Type", rows[0].ppc_type || "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${name}"`);
    res.setHeader("Cache-Control", "public, max-age=300");
    res.end(rows[0].ppc_data);
  } catch (error) {
    return fail(res, error);
  }
}
