require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");

async function setup() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
  });

  const database = process.env.DB_NAME || "huongson_hospital";
  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await connection.query(`USE \`${database}\``);

  const sql = fs.readFileSync(path.join(__dirname, "..", "database.sql"), "utf8");
  const statements = sql
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);

  for (const statement of statements) {
    await connection.query(statement);
  }

  await connection.query(
    "INSERT IGNORE INTO site_settings (setting_key, setting_value) VALUES (?, ?), (?, ?)",
    ["emergency_hotline", "115", "working_hours", "Thứ 2 - Thứ 6: 7h00 - 16h30; Thứ 7: 7h00 - 11h30, Cấp cứu 24/7"]
  );
  await connection.query(
    "INSERT IGNORE INTO categories (name, slug, sort_order) VALUES (?, ?, 1), (?, ?, 2), (?, ?, 3)",
    ["Tin tức - Hoạt động", "tin-tuc-hoat-dong", "Thông báo", "thong-bao", "Kiến thức y khoa", "kien-thuc-y-khoa"]
  );
  await connection.query(
    "INSERT IGNORE INTO departments (name, slug, is_featured, sort_order) VALUES (?, ?, 1, 1), (?, ?, 1, 2), (?, ?, 1, 3), (?, ?, 1, 4)",
    ["Khoa Khám bệnh", "khoa-kham-benh", "Khoa Nội", "khoa-noi", "Khoa Ngoại", "khoa-ngoai", "Khoa Sản", "khoa-san"]
  );

  const email = (process.env.ADMIN_EMAIL || "admin@huongson.local").toLowerCase();
  const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD || "Admin@123", 10);
  await connection.query(
    `INSERT INTO users (full_name, email, password_hash, role, is_active)
     VALUES (?, ?, ?, 'admin', 1)
     ON DUPLICATE KEY UPDATE full_name=VALUES(full_name), password_hash=VALUES(password_hash), role='admin', is_active=1`,
    [process.env.ADMIN_NAME || "Quản trị viên", email, passwordHash]
  );

  await connection.end();
  console.log(`Đã tạo database '${database}' và tài khoản admin '${email}'`);
}

setup().catch((error) => {
  console.error(error);
  process.exit(1);
});
