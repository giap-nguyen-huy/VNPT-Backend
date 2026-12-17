const jwt = require("jsonwebtoken");
const { AUTH_COOKIE_NAME } = require("../constants");

function getCookie(req, name) {
  const cookies = req.headers.cookie;
  if (!cookies) return null;

  const prefix = `${name}=`;
  const cookie = cookies
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(prefix));

  return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : null;
}

function authenticate(req, res, next) {
  const token = getCookie(req, AUTH_COOKIE_NAME);
  if (!token) return res.status(401).json({ message: "Chưa đăng nhập" });

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    return next();
  } catch {
    return res
      .status(401)
      .json({ message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn" });
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res
        .status(403)
        .json({ message: "Không có quyền thực hiện thao tác này" });
    }
    return next();
  };
}

module.exports = { authenticate, authorize };
