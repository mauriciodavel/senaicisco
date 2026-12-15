import { body, json, methodNotAllowed, fail } from "./_lib/http.js";
import {
  clearSession,
  createSession,
  isAdmin,
  validCredentials,
} from "./_lib/auth.js";

export default async function handler(req, res) {
  try {
    if (req.method === "GET")
      return json(res, 200, { authenticated: isAdmin(req) });
    if (req.method === "POST") {
      const input = await body(req);
      if (
        !validCredentials(
          String(input.user || ""),
          String(input.password || ""),
        )
      )
        return json(res, 401, { error: "Usuário ou senha inválidos." });
      createSession(res);
      return json(res, 200, { authenticated: true });
    }
    if (req.method === "DELETE") {
      clearSession(res);
      return json(res, 200, { authenticated: false });
    }
    return methodNotAllowed(res, ["GET", "POST", "DELETE"]);
  } catch (error) {
    return fail(res, error);
  }
}
