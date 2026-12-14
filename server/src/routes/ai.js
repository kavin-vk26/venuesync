const express = require('express');
const { authenticate, authorise } = require('../middleware/auth');
const { suggestSlotsHandler, estimateResourcesHandler, generateAnnouncementHandler } = require('../controllers/aiController');

const router = express.Router();

router.post('/suggest-slots',              authenticate, suggestSlotsHandler);
router.post('/estimate-resources',         authenticate, estimateResourcesHandler);
router.post('/generate-announcement/:eventId', authenticate, authorise('admin', 'operations_manager'), generateAnnouncementHandler);

module.exports = router;
