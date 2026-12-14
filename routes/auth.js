const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../config/db");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

router.post("/register", async (req, res, next) => {
  try {
    const fullName = req.body.full_name?.trim();
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;

    if (!fullName || !email || !password) {
      return res
        .status(400)
        .json({ message: "Thiếu họ tên, email hoặc mật khẩu" });
    }
    if (fullName.length > 100) {
      return res
        .status(400)
        .json({ message: "Họ tên không được vượt quá 100 ký tự" });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 150) {
      return res.status(400).json({ message: "Email không hợp lệ" });
    }
    if (password.length < 8 || password.length > 72) {
      return res
        .status(400)
        .json({ message: "Mật khẩu phải từ 8 đến 72 ký tự" });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await db.execute(
      "INSERT INTO users (full_name, email, password_hash, role, is_active) VALUES (?, ?, ?, 'editor', 1)",
      [fullName, email, passwordHash],
    );

    const [rows] = await db.execute(
      "SELECT id, full_name, email, role, is_active, created_at FROM users WHERE id = ? LIMIT 1",
      [result.insertId],
    );
    res.status(201).json({
      message: "Đăng ký thành công",
      user: rows[0],
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Email đã được sử dụng" });
    }
    next(error);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ message: "Thiếu email hoặc mật khẩu" });

    const [rows] = await db.execute(
      "SELECT id, full_name, email, password_hash, role, is_active FROM users WHERE email = ? LIMIT 1",
      [email.trim().toLowerCase()],
    );
    const user = rows[0];
    if (!user || !user.is_active)
      return res.status(401).json({ message: "Tài khoản không hợp lệ" });
    if (!(await bcrypt.compare(password, user.password_hash))) {
      return res
        .status(401)
        .json({ message: "Email hoặc mật khẩu không đúng" });
    }

    await db.execute("UPDATE users SET last_login_at = NOW() WHERE id = ?", [
      user.id,
    ]);
    const token = jwt.sign(
      {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        role: user.role,
      },
      process.env.JWT_SECRET || "development-secret",
      { expiresIn: process.env.JWT_EXPIRES_IN || "8h" },
    );
    res.json({
      token,
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get("/me", authenticate, async (req, res, next) => {
  try {
    const [rows] = await db.execute(
      "SELECT id, full_name, email, role, is_active, last_login_at FROM users WHERE id = ? LIMIT 1",
      [req.user.id],
    );
    if (!rows[0] || !rows[0].is_active)
      return res.status(401).json({ message: "Tài khoản không hợp lệ" });
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
