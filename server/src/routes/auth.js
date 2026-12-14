const express  = require('express');
const passport = require('../config/passport');
const { register, login, refresh, logout, googleCallback, me } = require('../controllers/authController');
const { registerRules, loginRules } = require('../validators/authValidators');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');

const router = express.Router();

router.post('/register', registerRules, validate, register);
router.post('/login',    loginRules,    validate, login);
router.post('/refresh',  refresh);
router.post('/logout',   logout);
router.get('/me',        authenticate,  me);

// Google OAuth
router.get('/google',
  passport.authenticate('google', { scope: ['profile', 'email'], session: false })
);
router.get('/google/callback',
  passport.authenticate('google', { session: false, failureRedirect: '/api/auth/google/failed' }),
  googleCallback
);
router.get('/google/failed', (req, res) =>
  res.status(401).json({ success: false, message: 'Google authentication failed' })
);

module.exports = router;
