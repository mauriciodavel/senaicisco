import mysql from "mysql2/promise";

let pool;
let schemaPromise;

export function db() {
  if (!pool) {
    const required = [
      "TIDB_HOST",
      "TIDB_USER",
      "TIDB_PASSWORD",
      "TIDB_DATABASE",
    ];
    const missing = required.filter((key) => !process.env[key]);
    if (missing.length)
      throw new Error(`Variáveis ausentes: ${missing.join(", ")}`);
    pool = mysql.createPool({
      host: process.env.TIDB_HOST,
      port: Number(process.env.TIDB_PORT || 4000),
      user: process.env.TIDB_USER,
      password: process.env.TIDB_PASSWORD,
      database: process.env.TIDB_DATABASE,
      ssl:
        process.env.TIDB_ENABLE_SSL === "false"
          ? undefined
          : { minVersion: "TLSv1.2" },
      waitForConnections: true,
      connectionLimit: 5,
      enableKeepAlive: true,
      charset: "utf8mb4",
    });
  }
  return pool;
}

export function ensureSchema() {
  if (!schemaPromise)
    schemaPromise = db()
      .execute(
        `
    CREATE TABLE IF NOT EXISTS mind_maps (
      id CHAR(36) PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      institution VARCHAR(255) NOT NULL DEFAULT '',
      workload DECIMAL(8,2) NOT NULL DEFAULT 0,
      map_data JSON NOT NULL,
      ppc_name VARCHAR(255) NULL,
      ppc_type VARCHAR(100) NULL,
      ppc_size INT UNSIGNED NULL,
      ppc_data LONGBLOB NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_mind_maps_name (name)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `,
      )
      .catch((error) => {
        schemaPromise = null;
        throw error;
      });
  return schemaPromise;
}
