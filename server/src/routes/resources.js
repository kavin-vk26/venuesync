const express = require('express');
const { authenticate, authorise } = require('../middleware/auth');
const { listResources, getResource, createResource, updateResource, getAvailability } = require('../controllers/resourcesController');

const router = express.Router();

router.get('/',                  listResources);        // public read-only: powers homepage resources section
router.get('/:id',               authenticate, getResource);
router.get('/:id/availability',  authenticate, getAvailability);
router.post('/',                 authenticate, authorise('admin'), createResource);
router.patch('/:id',             authenticate, authorise('admin'), updateResource);

module.exports = router;
