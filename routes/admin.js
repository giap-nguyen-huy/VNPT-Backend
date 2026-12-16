const express = require("express");
const db = require("../config/db");
const { uploadImage } = require("../config/cloudinary");
const bcrypt = require("bcryptjs");
const upload = require("../middleware/upload");
const { authenticate, authorize } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate);

function slugify(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function isEnabled(value) {
  return value === true || value === 1 || value === "1";
}

// Banners
router.get("/banners", async (req, res, next) => {
  try {
    const [rows] = await db.execute("SELECT * FROM banners ORDER BY sort_order,id");
    res.json(rows);
  } catch (error) { next(error); }
});

router.post("/banners", authorize("admin", "editor"), upload.single("image"), async (req, res, next) => {
  try {
    const title = req.body.title?.trim();
    if (!title) return res.status(400).json({ message: "Vui lòng nhập tiêu đề slide" });
    if (!req.file) return res.status(400).json({ message: "Vui lòng tải ảnh slide lên" });

    const imageUrl = await uploadImage(req.file);
    const sortOrder = Number.parseInt(req.body.sort_order, 10);
    const [result] = await db.execute(
      "INSERT INTO banners (title,image_url,link_url,sort_order,is_active) VALUES (?,?,?,?,?)",
      [title, imageUrl, req.body.link_url?.trim() || null,
        Number.isNaN(sortOrder) ? 0 : sortOrder, req.body.is_active === "0" ? 0 : 1]
    );
    const [rows] = await db.execute("SELECT * FROM banners WHERE id=?", [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.put("/banners/:id", authorize("admin", "editor"), upload.single("image"), async (req, res, next) => {
  try {
    const [existing] = await db.execute("SELECT * FROM banners WHERE id=? LIMIT 1", [req.params.id]);
    if (!existing[0]) return res.status(404).json({ message: "Không tìm thấy slide" });

    const title = req.body.title?.trim();
    if (!title) return res.status(400).json({ message: "Vui lòng nhập tiêu đề slide" });

    const imageUrl = req.file ? await uploadImage(req.file) : existing[0].image_url;
    const sortOrder = Number.parseInt(req.body.sort_order, 10);
    await db.execute(
      "UPDATE banners SET title=?,image_url=?,link_url=?,sort_order=?,is_active=? WHERE id=?",
      [title, imageUrl,
        req.body.link_url?.trim() || null, Number.isNaN(sortOrder) ? 0 : sortOrder,
        req.body.is_active === "0" ? 0 : 1, req.params.id]
    );
    const [rows] = await db.execute("SELECT * FROM banners WHERE id=?", [req.params.id]);
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.delete("/banners/:id", authorize("admin", "editor"), async (req, res, next) => {
  try {
    const [result] = await db.execute("DELETE FROM banners WHERE id=?", [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ message: "Không tìm thấy slide" });
    res.json({ message: "Đã xóa slide" });
  } catch (error) { next(error); }
});

// Posts
router.get("/posts", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const offset = (page - 1) * limit;
    const status = req.query.status;
    let where = "1=1";
    const params = [];
    if (["draft", "published"].includes(status)) { where += " AND p.status=?"; params.push(status); }
    if (req.query.category) { where += " AND p.category_id=?"; params.push(req.query.category); }
    if (req.query.search) { where += " AND p.title LIKE ?"; params.push(`%${req.query.search}%`); }
    const [rows] = await db.execute(
      `SELECT p.*,c.name AS category_name,u.full_name AS author_name FROM posts p
       JOIN categories c ON c.id=p.category_id JOIN users u ON u.id=p.author_id
       WHERE ${where} ORDER BY p.updated_at DESC LIMIT ${limit} OFFSET ${offset}`, params
    );
    const [count] = await db.execute(`SELECT COUNT(*) AS total FROM posts p WHERE ${where}`, params);
    res.json({ items: rows, pagination: { page, limit, total: count[0].total, totalPages: Math.ceil(count[0].total / limit) } });
  } catch (error) { next(error); }
});

router.post("/posts", authorize("admin", "editor"), upload.single("thumbnail"), async (req, res, next) => {
  try {
    const b = req.body;
    if (!b.title || !b.category_id || !b.content) return res.status(400).json({ message: "Thiếu tiêu đề, chuyên mục hoặc nội dung" });
    const slug = b.slug?.trim() ? slugify(b.slug) : slugify(b.title);
    let published_at = b.status === "published" ? (b.published_at || new Date()) : null;
    const thumbnail_url = req.file ? await uploadImage(req.file) : b.thumbnail_url || null;
    const [result] = await db.execute(
      `INSERT INTO posts (category_id,author_id,title,slug,summary,content,thumbnail_url,status,is_featured,published_at,meta_title,meta_description,meta_keywords,og_image_url)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [b.category_id, req.user.id, b.title.trim(), slug, b.summary || null, b.content, thumbnail_url,
       b.status === "published" ? "published" : "draft", b.is_featured ? 1 : 0, published_at,
       b.meta_title || null, b.meta_description || null, b.meta_keywords || null, b.og_image_url || null]
    );
    const [rows] = await db.execute("SELECT * FROM posts WHERE id=?", [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Slug bài viết đã tồn tại" });
    next(error);
  }
});

router.put("/posts/:id", authorize("admin", "editor"), upload.single("thumbnail"), async (req, res, next) => {
  try {
    const [existing] = await db.execute("SELECT * FROM posts WHERE id=? LIMIT 1", [req.params.id]);
    if (!existing[0]) return res.status(404).json({ message: "Không tìm thấy bài viết" });
    if (req.user.role !== "admin" && existing[0].author_id !== req.user.id) {
      return res.status(403).json({ message: "Biên tập viên chỉ được sửa bài của mình" });
    }
    const b = req.body;
    const status = b.status || existing[0].status;
    const thumbnail_url = req.file ? await uploadImage(req.file) : (b.thumbnail_url ?? existing[0].thumbnail_url);
    const published_at = status === "published" ? (b.published_at || existing[0].published_at || new Date()) : null;
    await db.execute(
      `UPDATE posts SET category_id=?,title=?,slug=?,summary=?,content=?,thumbnail_url=?,status=?,is_featured=?,published_at=?,
       meta_title=?,meta_description=?,meta_keywords=?,og_image_url=? WHERE id=?`,
      [b.category_id || existing[0].category_id, b.title || existing[0].title,
       b.slug ? slugify(b.slug) : existing[0].slug, b.summary ?? existing[0].summary, b.content || existing[0].content,
       thumbnail_url, status, b.is_featured === undefined ? existing[0].is_featured : (b.is_featured ? 1 : 0),
       published_at, b.meta_title ?? existing[0].meta_title, b.meta_description ?? existing[0].meta_description,
       b.meta_keywords ?? existing[0].meta_keywords, b.og_image_url ?? existing[0].og_image_url, req.params.id]
    );
    const [rows] = await db.execute("SELECT * FROM posts WHERE id=?", [req.params.id]);
    res.json(rows[0]);
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Slug bài viết đã tồn tại" });
    next(error);
  }
});

router.delete("/posts/:id", authorize("admin", "editor"), async (req, res, next) => {
  try {
    const [existing] = await db.execute("SELECT author_id FROM posts WHERE id=? LIMIT 1", [req.params.id]);
    if (!existing[0]) return res.status(404).json({ message: "Không tìm thấy bài viết" });
    if (req.user.role !== "admin" && existing[0].author_id !== req.user.id) {
      return res.status(403).json({ message: "Biên tập viên chỉ được xóa bài của mình" });
    }
    await db.execute("DELETE FROM posts WHERE id=?", [req.params.id]);
    res.json({ message: "Đã xóa bài viết" });
  } catch (error) { next(error); }
});

// Categories
router.get("/categories", async (req, res, next) => {
  try {
    const [rows] = await db.execute("SELECT * FROM categories ORDER BY sort_order,id");
    res.json(rows);
  } catch (error) { next(error); }
});
router.post("/categories", authorize("admin", "editor"), async (req, res, next) => {
  try {
    const b = req.body;
    if (!b.name) return res.status(400).json({ message: "Thiếu tên chuyên mục" });
    const [r] = await db.execute(
      "INSERT INTO categories (parent_id,name,slug,description,sort_order,is_active) VALUES (?,?,?,?,?,?)",
      [b.parent_id || null, b.name, b.slug ? slugify(b.slug) : slugify(b.name), b.description || null, b.sort_order || 0, b.is_active === undefined ? 1 : (b.is_active ? 1 : 0)]
    );
    res.status(201).json({ id: r.insertId });
  } catch (error) { next(error); }
});
router.put("/categories/:id", authorize("admin", "editor"), async (req, res, next) => {
  try {
    const b = req.body;
    await db.execute(
      "UPDATE categories SET parent_id=?,name=COALESCE(?,name),slug=COALESCE(?,slug),description=?,sort_order=?,is_active=? WHERE id=?",
      [b.parent_id || null, b.name || null, b.slug ? slugify(b.slug) : null, b.description || null, b.sort_order || 0, b.is_active === undefined ? 1 : (b.is_active ? 1 : 0), req.params.id]
    );
    res.json({ message: "Đã cập nhật chuyên mục" });
  } catch (error) { next(error); }
});
router.delete("/categories/:id", authorize("admin"), async (req, res, next) => {
  try {
    await db.execute("DELETE FROM categories WHERE id=?", [req.params.id]);
    res.json({ message: "Đã xóa chuyên mục" });
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2") return res.status(409).json({ message: "Không thể xóa chuyên mục đang có bài viết" });
    next(error);
  }
});

// Appointments
router.get("/appointments", authorize("admin", "editor"), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const offset = (page - 1) * limit;
    let where = "1=1";
    const params = [];
    if (req.query.date) { where += " AND a.appointment_date=?"; params.push(req.query.date); }
    if (req.query.department_id) { where += " AND a.department_id=?"; params.push(req.query.department_id); }
    if (["pending", "confirmed", "cancelled"].includes(req.query.status)) { where += " AND a.status=?"; params.push(req.query.status); }
    if (req.query.search) { where += " AND (a.full_name LIKE ? OR a.phone LIKE ? OR a.booking_code LIKE ?)"; params.push(`%${req.query.search}%`, `%${req.query.search}%`, `%${req.query.search}%`); }
    const [rows] = await db.execute(
      `SELECT a.*,d.name AS department_name,u.full_name AS handled_by_name FROM appointments a
       JOIN departments d ON d.id=a.department_id LEFT JOIN users u ON u.id=a.handled_by
       WHERE ${where} ORDER BY a.appointment_date,a.created_at DESC LIMIT ${limit} OFFSET ${offset}`, params
    );
    const [count] = await db.execute(`SELECT COUNT(*) AS total FROM appointments a WHERE ${where}`, params);
    res.json({ items: rows, pagination: { page, limit, total: count[0].total, totalPages: Math.ceil(count[0].total / limit) } });
  } catch (error) { next(error); }
});

router.patch("/appointments/:id/status", authorize("admin", "editor"), async (req, res, next) => {
  const conn = await db.getConnection();
  try {
    const { status, note } = req.body;
    if (!["pending", "confirmed", "cancelled"].includes(status)) return res.status(400).json({ message: "Trạng thái không hợp lệ" });
    await conn.beginTransaction();
    const [rows] = await conn.execute("SELECT status FROM appointments WHERE id=? LIMIT 1", [req.params.id]);
    if (!rows[0]) throw Object.assign(new Error("Không tìm thấy lịch hẹn"), { status: 404 });
    await conn.execute(
      "UPDATE appointments SET status=?,admin_note=?,handled_by=?,handled_at=NOW() WHERE id=?",
      [status, note || null, req.user.id, req.params.id]
    );
    await conn.execute(
      "INSERT INTO appointment_status_logs (appointment_id,old_status,new_status,changed_by,note) VALUES (?,?,?,?,?)",
      [req.params.id, rows[0].status, status, req.user.id, note || null]
    );
    await conn.commit();
    res.json({ message: "Đã cập nhật trạng thái" });
  } catch (error) {
    await conn.rollback();
    next(error);
  } finally { conn.release(); }
});

router.post("/upload", authorize("admin", "editor"), upload.single("image"), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: "Chưa có ảnh" });
    const url = await uploadImage(req.file);
    res.status(201).json({ url });
  } catch (error) {
    next(error);
  }
});

// Departments
router.get("/departments", async (req, res, next) => {
  try {
    const [rows] = await db.execute("SELECT * FROM departments ORDER BY sort_order,id");
    res.json(rows);
  } catch (error) { next(error); }
});
router.post("/departments", authorize("admin"), upload.single("image"), async (req, res, next) => {
  try {
    const b = req.body;
    const name = b.name?.trim();
    const slug = slugify(b.slug?.trim() || name || "");
    if (!name) return res.status(400).json({ message: "Vui lòng nhập tên chuyên khoa" });
    if (!slug) return res.status(400).json({ message: "Slug chuyên khoa không hợp lệ" });
    const imageUrl = req.file ? await uploadImage(req.file) : b.image_url || null;
    const sortOrder = Number.parseInt(b.sort_order, 10);
    const [r] = await db.execute(
      `INSERT INTO departments (name,slug,summary,description,image_url,phone,location,is_featured,accepts_booking,sort_order,is_active)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [name,slug,b.summary?.trim() || null,b.description || null,imageUrl,b.phone?.trim() || null,b.location?.trim() || null,
       isEnabled(b.is_featured) ? 1 : 0,b.accepts_booking === undefined || isEnabled(b.accepts_booking) ? 1 : 0,
       Number.isNaN(sortOrder) ? 0 : sortOrder,b.is_active === undefined || isEnabled(b.is_active) ? 1 : 0]
    );
    res.status(201).json({ id:r.insertId });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Slug chuyên khoa đã tồn tại" });
    next(error);
  }
});
router.put("/departments/:id", authorize("admin"), upload.single("image"), async (req, res, next) => {
  try {
    const b = req.body;
    const [existing] = await db.execute("SELECT * FROM departments WHERE id=? LIMIT 1", [req.params.id]);
    if (!existing[0]) return res.status(404).json({ message: "Không tìm thấy chuyên khoa" });
    const name = b.name?.trim();
    if (!name) return res.status(400).json({ message: "Vui lòng nhập tên chuyên khoa" });
    const slugValue = b.slug?.trim();
    const slug = slugValue ? slugify(slugValue) : existing[0].slug;
    if (!slug) return res.status(400).json({ message: "Slug chuyên khoa không hợp lệ" });
    const imageUrl = req.file ? await uploadImage(req.file) : b.image_url || existing[0].image_url;
    const sortOrder = Number.parseInt(b.sort_order, 10);
    await db.execute(
      `UPDATE departments SET name=?,slug=?,summary=?,description=?,image_url=?,phone=?,location=?,
       is_featured=?,accepts_booking=?,sort_order=?,is_active=? WHERE id=?`,
      [name,slug,b.summary?.trim() || null,b.description || null,imageUrl,
       b.phone?.trim() || null,b.location?.trim() || null,
       b.is_featured === undefined ? existing[0].is_featured : (isEnabled(b.is_featured) ? 1 : 0),
       b.accepts_booking === undefined ? existing[0].accepts_booking : (isEnabled(b.accepts_booking) ? 1 : 0),
       b.sort_order === undefined ? existing[0].sort_order : (Number.isNaN(sortOrder) ? 0 : sortOrder),
       b.is_active === undefined ? existing[0].is_active : (isEnabled(b.is_active) ? 1 : 0),req.params.id]
    );
    res.json({message:"Đã cập nhật khoa"});
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Slug chuyên khoa đã tồn tại" });
    next(error);
  }
});

// Users - admin only
router.get("/users", authorize("admin"), async (req, res, next) => {
  try {
    const [rows] = await db.execute("SELECT id,full_name,email,role,is_active,last_login_at,created_at,updated_at FROM users ORDER BY id");
    res.json(rows);
  } catch (error) { next(error); }
});
router.patch("/users/:id/approve", authorize("admin"), async (req, res, next) => {
  try {
    const [result] = await db.execute(
      "UPDATE users SET is_active=1 WHERE id=? AND role='editor' AND is_active=0",
      [req.params.id]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ message: "Không tìm thấy yêu cầu đăng ký đang chờ duyệt" });
    }
    res.json({ message: "Đã duyệt tài khoản biên tập viên" });
  } catch (error) { next(error); }
});
router.post("/users", authorize("admin"), async (req, res, next) => {
  try {
    const { full_name,email,password,role } = req.body;
    if (!full_name || !email || !password) return res.status(400).json({message:"Thiếu thông tin tài khoản"});
    if (!["admin","editor"].includes(role)) return res.status(400).json({message:"Vai trò không hợp lệ"});
    const password_hash = await bcrypt.hash(password,10);
    const [r] = await db.execute(
      "INSERT INTO users (full_name,email,password_hash,role,is_active) VALUES (?,?,?,?,1)",
      [full_name,email.trim().toLowerCase(),password_hash,role]
    );
    res.status(201).json({id:r.insertId});
  } catch(error){
    if(error.code==="ER_DUP_ENTRY") return res.status(409).json({message:"Email đã tồn tại"});
    next(error);
  }
});

module.exports = router;
