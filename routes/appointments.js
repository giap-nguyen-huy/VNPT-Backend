const express = require("express");
const db = require("../config/db");

const router = express.Router();

function randomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "HS";
  for (let i = 0; i < 6; i++) result += chars[Math.floor(Math.random() * chars.length)];
  return result;
}

function normalizePhone(phone) {
  return String(phone || "").replace(/\D/g, "");
}

router.post("/", async (req, res, next) => {
  const { full_name, phone, date_of_birth, national_id, department_id, appointment_date, session, symptoms } = req.body;
  if (!full_name || !phone || !department_id || !appointment_date || !session) {
    return res.status(400).json({ message: "Vui lòng nhập đầy đủ thông tin bắt buộc" });
  }
  const normalizedPhone = normalizePhone(phone);
  if (!/^\d{8,15}$/.test(normalizedPhone)) {
    return res.status(400).json({ message: "Số điện thoại không hợp lệ" });
  }
  if (!date_of_birth && !national_id) {
    return res.status(400).json({ message: "Cần nhập ngày sinh hoặc số CCCD/CMND" });
  }
  if (!["morning", "afternoon"].includes(session)) {
    return res.status(400).json({ message: "Buổi khám không hợp lệ" });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(appointment_date) || appointment_date < new Date().toISOString().slice(0, 10)) {
    return res.status(400).json({ message: "Ngày khám không hợp lệ" });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [deps] = await conn.execute("SELECT id,accepts_booking FROM departments WHERE id=? AND is_active=1 LIMIT 1", [department_id]);
    if (!deps[0]) throw Object.assign(new Error("Chuyên khoa không tồn tại"), { status: 400 });
    if (!deps[0].accepts_booking) throw Object.assign(new Error("Chuyên khoa không nhận đặt lịch"), { status: 400 });

    let booking_code;
    for (let i = 0; i < 5; i++) {
      booking_code = randomCode();
      const [exists] = await conn.execute("SELECT id FROM appointments WHERE booking_code=? LIMIT 1", [booking_code]);
      if (!exists[0]) break;
    }
    const [result] = await conn.execute(
      `INSERT INTO appointments (booking_code,full_name,phone,date_of_birth,national_id,department_id,appointment_date,session,symptoms)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [booking_code, full_name.trim(), normalizedPhone, date_of_birth || null, national_id || null, department_id, appointment_date, session, symptoms || null]
    );
    await conn.execute(
      "INSERT INTO appointment_status_logs (appointment_id,old_status,new_status,note) VALUES (?,NULL,'pending','Đặt lịch trực tuyến')",
      [result.insertId]
    );
    await conn.commit();
    res.status(201).json({ message: "Đặt lịch thành công", booking_code, appointment_id: result.insertId });
  } catch (error) {
    await conn.rollback();
    next(error);
  } finally {
    conn.release();
  }
});

router.get("/lookup", async (req, res, next) => {
  try {
    const { phone, booking_code } = req.query;
    if (!phone || !booking_code) return res.status(400).json({ message: "Cần nhập số điện thoại và mã đặt lịch" });
    const normalizedPhone = normalizePhone(phone);
    if (!/^\d{8,15}$/.test(normalizedPhone)) {
      return res.status(400).json({ message: "Số điện thoại không hợp lệ" });
    }
    const [rows] = await db.execute(
      `SELECT a.id,a.booking_code,a.full_name,a.phone,a.appointment_date,a.session,a.status,a.admin_note,a.created_at,d.name AS department_name
       FROM appointments a JOIN departments d ON d.id=a.department_id
       WHERE REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(a.phone,' ',''),'-',''),'(',''),')',''),'.',''),'+','')=? AND a.booking_code=? LIMIT 1`,
      [normalizedPhone, String(booking_code).trim()]
    );
    if (!rows[0]) return res.status(404).json({ message: "Không tìm thấy lịch hẹn" });
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
