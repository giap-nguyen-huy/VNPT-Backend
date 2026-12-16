const { v2: cloudinary } = require("cloudinary");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

async function uploadImage(file) {
  const missingConfig = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]
    .filter((name) => !process.env[name]);
  if (missingConfig.length) {
    throw new Error(`Thiếu cấu hình Cloudinary: ${missingConfig.join(", ")}`);
  }
  if (!file?.buffer) {
    throw new Error("Không có dữ liệu ảnh để tải lên");
  }

  const result = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: process.env.CLOUDINARY_FOLDER || "huongson", resource_type: "image" },
      (error, uploaded) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(uploaded);
      }
    );
    stream.end(file.buffer);
  });

  if (!result?.secure_url) {
    throw new Error("Cloudinary không trả về URL ảnh");
  }

  return result.secure_url;
}

module.exports = { uploadImage };
