import fs from "node:fs";
import { db, ensureSchema } from "../api/_lib/db.js";
import crypto from "node:crypto";

const html = fs.readFileSync(new URL("../aad.html", import.meta.url), "utf8");
const match = html.match(
  /const\s+initial\s*=\s*(\{[\s\S]*?\});\s*const\s+colors\s*=/,
);
if (!match)
  throw new Error(
    "Não foi possível extrair o mapa do arquivo legado aad.html.",
  );
const map = Function(`"use strict"; return (${match[1]});`)();

await ensureSchema();
const [existing] = await db().execute(
  "SELECT id FROM mind_maps WHERE name=? LIMIT 1",
  [map.name],
);
if (existing.length) {
  console.log("O mapa atual já existe; nenhuma alteração foi feita.");
} else {
  await db().execute(
    "INSERT INTO mind_maps (id,name,institution,workload,map_data) VALUES (?,?,?,?,?)",
    [
      crypto.randomUUID(),
      map.name,
      map.institution || "",
      Number(map.hours || 0),
      JSON.stringify(map),
    ],
  );
  console.log("Mapa atual importado com sucesso.");
}
await db().end();
