const express = require('express');
const { authenticate } = require('../middleware/auth');
const { listNotifications, markRead } = require('../controllers/notificationsController');

const router = express.Router();

router.get('/',           authenticate, listNotifications);
router.patch('/:id/read', authenticate, markRead);
router.patch('/read-all', authenticate, markRead);

module.exports = router;
