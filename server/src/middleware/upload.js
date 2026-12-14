const multer = require('multer');
const path   = require('path');
const fs     = require('fs');

// Store uploads in client/assets so the frontend server can serve them directly
const UPLOAD_DIR = path.join(__dirname, '..', '..', '..', 'client', 'assets', 'posters');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext  = path.extname(file.originalname).toLowerCase();
    const safe = Date.now() + '-' + Math.random().toString(36).slice(2, 8) + ext;
    cb(null, safe);
  },
});

const ALLOWED = /\.(jpg|jpeg|png|webp|avif|gif)$/i;

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 }, // 8 MB
  fileFilter: (req, file, cb) => {
    if (ALLOWED.test(path.extname(file.originalname))) cb(null, true);
    else cb(new Error('Only image files are allowed (jpg, png, webp, avif, gif)'));
  },
});

module.exports = upload;
