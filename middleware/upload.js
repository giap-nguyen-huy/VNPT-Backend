const multer = require("multer");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Number(process.env.MAX_UPLOAD_SIZE || 5 * 1024 * 1024) },
  fileFilter(req, file, cb) {
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.mimetype)) {
      return cb(new Error("Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF"));
    }
    cb(null, true);
  },
});

module.exports = upload;
