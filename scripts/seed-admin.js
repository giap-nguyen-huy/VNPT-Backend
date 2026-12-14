require("dotenv").config();
const bcrypt = require("bcryptjs");
const db = require("../config/db");

async function seed() {
  const email = (process.env.ADMIN_EMAIL || "admin@huongson.local").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "Admin@123";
  const fullName = process.env.ADMIN_NAME || "Quản trị viên";
  const passwordHash = await bcrypt.hash(password, 10);

  await db.execute(
    `INSERT INTO users (full_name,email,password_hash,role,is_active)
     VALUES (?,?,?,?,1)
     ON DUPLICATE KEY UPDATE full_name=VALUES(full_name),password_hash=VALUES(password_hash),role='admin',is_active=1`,
    [fullName, email, passwordHash, "admin"]
  );
  console.log(`Đã tạo/cập nhật tài khoản admin: ${email}`);
  await db.end();
}

seed().catch((error) => {
  console.error(error);
  process.exit(1);
});
