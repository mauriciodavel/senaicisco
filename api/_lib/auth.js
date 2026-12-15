import crypto from "node:crypto";

const COOKIE = "senai_admin";
const DAY = 86400;
const encode = (value) => Buffer.from(value).toString("base64url");

function signature(payload) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("SESSION_SECRET deve ter ao menos 32 caracteres.");
  return crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
}

function equal(a, b) {
  const x = Buffer.from(String(a)),
    y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function validCredentials(user, password) {
  return (
    Boolean(process.env.ADMIN_USER && process.env.ADMIN_PASSWORD) &&
    equal(user, process.env.ADMIN_USER) &&
    equal(password, process.env.ADMIN_PASSWORD)
  );
}

export function createSession(res) {
  const payload = encode(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + DAY }),
  );
  const secure = process.env.VERCEL ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${payload}.${signature(payload)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${DAY}${secure}`,
  );
}

export function clearSession(res) {
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`,
  );
}

export function isAdmin(req) {
  try {
    const cookies = Object.fromEntries(
      (req.headers.cookie || "")
        .split(";")
        .filter(Boolean)
        .map((part) => part.trim().split(/=(.*)/s).slice(0, 2)),
    );
    const [payload, sig] = (cookies[COOKIE] || "").split(".");
    if (!payload || !sig || !equal(signature(payload), sig)) return false;
    return (
      JSON.parse(Buffer.from(payload, "base64url")).exp > Date.now() / 1000
    );
  } catch {
    return false;
  }
}

export function requireAdmin(req, res, json) {
  if (isAdmin(req)) return true;
  json(res, 401, { error: "Autenticação administrativa necessária." });
  return false;
}
