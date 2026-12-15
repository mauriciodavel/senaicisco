import crypto from "node:crypto";
import { db, ensureSchema } from "./_lib/db.js";
import { body, json, methodNotAllowed, fail } from "./_lib/http.js";
import { requireAdmin } from "./_lib/auth.js";

const MAX_PDF_BYTES = 3 * 1024 * 1024;
const select = `SELECT id,name,institution,workload,map_data,ppc_name,ppc_type,ppc_size,created_at,updated_at FROM mind_maps`;

function normalized(input) {
  const map = input.map || input.map_data;
  if (!map || !Array.isArray(map.modules))
    throw Object.assign(new Error("Mapa inválido."), { status: 400 });
  const name = String(input.name || map.name || "").trim();
  if (!name)
    throw Object.assign(new Error("Informe o nome do curso."), { status: 400 });
  map.name = name;
  map.institution = String(input.institution ?? map.institution ?? "").trim();
  map.hours = Math.max(0, Number(input.workload ?? map.hours ?? 0));
  return { name, institution: map.institution, workload: map.hours, map };
}

function parsePdf(input) {
  if (!input) return null;
  if (input.remove) return { name: null, type: null, size: null, data: null };
  const match = String(input.data || "").match(
    /^data:application\/pdf;base64,(.+)$/s,
  );
  if (!match)
    throw Object.assign(new Error("O anexo deve ser um arquivo PDF."), {
      status: 400,
    });
  const data = Buffer.from(match[1], "base64");
  if (data.length > MAX_PDF_BYTES)
    throw Object.assign(new Error("O PDF deve ter no máximo 3 MB."), {
      status: 413,
    });
  if (data.subarray(0, 4).toString() !== "%PDF")
    throw Object.assign(new Error("Conteúdo PDF inválido."), { status: 400 });
  return {
    name: String(input.name || "ppc.pdf").slice(0, 255),
    type: "application/pdf",
    size: data.length,
    data,
  };
}

function row(value) {
  if (typeof value.map_data === "string")
    value.map_data = JSON.parse(value.map_data);
  value.workload = Number(value.workload);
  value.has_ppc = Boolean(value.ppc_name);
  return value;
}

export default async function handler(req, res) {
  try {
    await ensureSchema();
    const id = String(req.query.id || "");
    if (req.method === "GET") {
      if (id) {
        const [rows] = await db().execute(`${select} WHERE id=? LIMIT 1`, [id]);
        return rows[0]
          ? json(res, 200, row(rows[0]))
          : json(res, 404, { error: "Mapa não encontrado." });
      }
      const [rows] = await db().query(`${select} ORDER BY name`);
      return json(res, 200, rows.map(row));
    }
    if (!requireAdmin(req, res, json)) return;
    if (req.method === "POST") {
      const input = await body(req),
        value = normalized(input),
        pdf = parsePdf(input.pdf),
        newId = crypto.randomUUID();
      await db().execute(
        `INSERT INTO mind_maps (id,name,institution,workload,map_data,ppc_name,ppc_type,ppc_size,ppc_data) VALUES (?,?,?,?,?,?,?,?,?)`,
        [
          newId,
          value.name,
          value.institution,
          value.workload,
          JSON.stringify(value.map),
          pdf?.name || null,
          pdf?.type || null,
          pdf?.size || null,
          pdf?.data || null,
        ],
      );
      return json(res, 201, { id: newId });
    }
    if (req.method === "PUT") {
      if (!id) return json(res, 400, { error: "ID não informado." });
      const input = await body(req),
        value = normalized(input),
        pdf = parsePdf(input.pdf);
      let sql = `UPDATE mind_maps SET name=?,institution=?,workload=?,map_data=?`,
        params = [
          value.name,
          value.institution,
          value.workload,
          JSON.stringify(value.map),
        ];
      if (pdf) {
        sql += `,ppc_name=?,ppc_type=?,ppc_size=?,ppc_data=?`;
        params.push(pdf.name, pdf.type, pdf.size, pdf.data);
      }
      params.push(id);
      const [result] = await db().execute(`${sql} WHERE id=?`, params);
      return result.affectedRows
        ? json(res, 200, { id })
        : json(res, 404, { error: "Mapa não encontrado." });
    }
    if (req.method === "DELETE") {
      if (!id) return json(res, 400, { error: "ID não informado." });
      const [result] = await db().execute(`DELETE FROM mind_maps WHERE id=?`, [
        id,
      ]);
      return result.affectedRows
        ? json(res, 200, { deleted: true })
        : json(res, 404, { error: "Mapa não encontrado." });
    }
    return methodNotAllowed(res, ["GET", "POST", "PUT", "DELETE"]);
  } catch (error) {
    if (error.status) return json(res, error.status, { error: error.message });
    return fail(res, error);
  }
}
