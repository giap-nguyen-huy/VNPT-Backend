require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");
const { rateLimit } = require("express-rate-limit");
const multer = require("multer");

const authRoutes = require("./routes/auth");
const publicRoutes = require("./routes/public");
const appointmentRoutes = require("./routes/appointments");
const adminRoutes = require("./routes/admin");

const app = express();

app.use(
  cors({
    origin: process.env.FRONTEND_URL
      ? process.env.FRONTEND_URL.split(",").map((v) => v.trim())
      : true,
    credentials: true,
  }),
);
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.use(
  "/api/auth",
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true }),
  authRoutes,
);
app.use("/api", publicRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/admin", adminRoutes);

app.get("/", (req, res) => {
  res.json({ name: "Hương Sơn Hospital API", status: "ok" });
});

app.use((req, res) => {
  res.status(404).json({ message: "API không tồn tại" });
});

app.use((error, req, res, next) => {
  if (error.status) {
    if (error.status >= 500) console.error(error);
    return res.status(error.status).json({ message: error.message });
  }
  if (error.code === "LIMIT_FILE_SIZE")
    return res.status(413).json({ message: "Kích thước ảnh quá lớn" });
  if (error instanceof multer.MulterError)
    return res.status(400).json({ message: error.message });
  console.error(error);
  res
    .status(500)
    .json({
      message: "Lỗi máy chủ",
      detail:
        process.env.NODE_ENV === "development" ? error.message : undefined,
    });
});

const PORT = Number(process.env.PORT || 3000);
if (!process.env.JWT_SECRET) {
  console.error("Thiếu biến môi trường JWT_SECRET");
  process.exit(1);
}
app.listen(PORT, () => console.log(`Server chạy tại http://localhost:${PORT}`));
