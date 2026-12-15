const express = require("express");
const db = require("../config/db");

const router = express.Router();

router.get("/home", async (req, res, next) => {
  try {
    const [featuredPosts] = await db.execute(
      "SELECT p.id,p.title,p.slug,p.summary,p.thumbnail_url,p.published_at,c.name AS category_name,c.slug AS category_slug FROM posts p JOIN categories c ON c.id=p.category_id WHERE p.status='published' ORDER BY p.is_featured DESC,p.published_at DESC LIMIT 6"
    );
    const [departments] = await db.execute(
      "SELECT id,name,slug,summary,image_url,phone,location,is_featured FROM departments WHERE is_active=1 AND is_featured=1 ORDER BY sort_order,id LIMIT 8"
    );
    const [banners] = await db.execute(
      "SELECT id,title,image_url,link_url FROM banners WHERE is_active=1 AND (start_at IS NULL OR start_at <= NOW()) AND (end_at IS NULL OR end_at >= NOW()) ORDER BY sort_order,id"
    );
    const [menus] = await db.execute(
      "SELECT id,parent_id,title,url,sort_order,dynamic_source FROM menus WHERE is_active=1 ORDER BY sort_order,id"
    );
    const dynamicMenus = await Promise.all(menus.map(async (menu) => {
      if (menu.dynamic_source === "categories") {
        const [categories] = await db.execute(
          "SELECT id,name,slug,sort_order FROM categories WHERE is_active=1 ORDER BY sort_order,id"
        );
        return categories.map((category) => ({
          id: `category-${category.id}`,
          parent_id: menu.id,
          title: category.name,
          url: `/tin-tuc?category=${encodeURIComponent(category.slug)}`,
          sort_order: category.sort_order,
        }));
      }

      if (menu.dynamic_source === "departments") {
        const [sourceDepartments] = await db.execute(
          "SELECT id,name,slug,sort_order FROM departments WHERE is_active=1 ORDER BY sort_order,id"
        );
        return sourceDepartments.map((department) => ({
          id: `department-${department.id}`,
          parent_id: menu.id,
          title: department.name,
          url: `/chuyen-khoa/${encodeURIComponent(department.slug)}`,
          sort_order: department.sort_order,
        }));
      }

      return [];
    }));
    menus.push(...dynamicMenus.flat());
    const [settings] = await db.execute("SELECT setting_key,setting_value FROM site_settings");
    res.json({ banners, menus, departments, featuredPosts, settings: Object.fromEntries(settings.map((x) => [x.setting_key, x.setting_value])) });
  } catch (error) {
    next(error);
  }
});

router.get("/posts", async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const offset = (page - 1) * limit;
    const category = req.query.category?.trim();
    const search = req.query.search?.trim();

    let where = "p.status = 'published'";
    const params = [];
    if (category) { where += " AND c.slug = ?"; params.push(category); }
    if (search) { where += " AND (p.title LIKE ? OR p.summary LIKE ?)"; params.push(`%${search}%`, `%${search}%`); }

    const [rows] = await db.execute(
      `SELECT p.id,p.title,p.slug,p.summary,p.thumbnail_url,p.published_at,p.view_count,p.meta_title,p.meta_description,p.og_image_url,c.id AS category_id,c.name AS category_name,c.slug AS category_slug,u.full_name AS author_name
       FROM posts p JOIN categories c ON c.id=p.category_id JOIN users u ON u.id=p.author_id
       WHERE ${where} ORDER BY p.published_at DESC,p.id DESC LIMIT ${limit} OFFSET ${offset}`,
      params
    );
    const [countRows] = await db.execute(
      `SELECT COUNT(*) AS total FROM posts p JOIN categories c ON c.id=p.category_id WHERE ${where}`,
      params
    );
    res.json({ items: rows, pagination: { page, limit, total: countRows[0].total, totalPages: Math.ceil(countRows[0].total / limit) } });
  } catch (error) {
    next(error);
  }
});

router.get("/posts/:slug", async (req, res, next) => {
  try {
    const [rows] = await db.execute(
      `SELECT p.*,c.name AS category_name,c.slug AS category_slug,u.full_name AS author_name
       FROM posts p JOIN categories c ON c.id=p.category_id JOIN users u ON u.id=p.author_id
       WHERE p.slug=? AND p.status='published' LIMIT 1`,
      [req.params.slug]
    );
    if (!rows[0]) return res.status(404).json({ message: "Không tìm thấy bài viết" });
    await db.execute("UPDATE posts SET view_count=view_count+1 WHERE id=?", [rows[0].id]);
    const [related] = await db.execute(
      "SELECT id,title,slug,summary,thumbnail_url,published_at FROM posts WHERE status='published' AND category_id=? AND id<>? ORDER BY published_at DESC LIMIT 4",
      [rows[0].category_id, rows[0].id]
    );
    res.json({ post: rows[0], related });
  } catch (error) {
    next(error);
  }
});

router.get("/categories", async (req, res, next) => {
  try {
    const [rows] = await db.execute("SELECT id,parent_id,name,slug,description,sort_order FROM categories WHERE is_active=1 ORDER BY sort_order,id");
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.get("/departments", async (req, res, next) => {
  try {
    const [rows] = await db.execute(
      "SELECT id,name,slug,summary,description,image_url,phone,location,is_featured,accepts_booking FROM departments WHERE is_active=1 ORDER BY sort_order,id"
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.get("/departments/:slug", async (req, res, next) => {
  try {
    const [rows] = await db.execute("SELECT * FROM departments WHERE slug=? AND is_active=1 LIMIT 1", [req.params.slug]);
    if (!rows[0]) return res.status(404).json({ message: "Không tìm thấy khoa" });
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.get("/services", async (req, res, next) => {
  try {
    const [groups] = await db.execute("SELECT id,name,sort_order FROM service_groups WHERE is_active=1 ORDER BY sort_order,id");
    const [services] = await db.execute(
      `SELECT s.id,s.group_id,s.code,s.name,s.unit,s.price,s.note
       FROM services s JOIN service_groups g ON g.id=s.group_id
       WHERE s.is_active=1 AND g.is_active=1 ORDER BY g.sort_order,g.id,s.id`
    );
    res.json({ groups, services });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
