const mysql = require("mysql2/promise");

const host = process.env.DB_HOST || "localhost";
const isLocalHost = ["localhost", "127.0.0.1", "::1"].includes(
  host.toLowerCase(),
);

const pool = mysql.createPool({
  host,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "huongson_hospital",
  ssl: isLocalHost ? undefined : { minVersion: "TLSv1.2" },
  waitForConnections: true,
  connectionLimit: 10,
  timezone: "Z",
});

module.exports = pool;
