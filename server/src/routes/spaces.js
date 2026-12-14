const express = require('express');
const { authenticate, authorise } = require('../middleware/auth');
const { listSpaces, getSpace, createSpace, updateSpace, createLayout, updateLayout, deleteLayout } = require('../controllers/spacesController');

const router = express.Router();

router.get('/',    listSpaces);                 // public read-only: powers the public homepage venue showcase
router.get('/:id', authenticate, getSpace);
router.post('/',   authenticate, authorise('admin'), createSpace);
router.patch('/:id', authenticate, authorise('admin'), updateSpace);

// Layouts nested under spaces
router.post('/:id/layouts',                    authenticate, authorise('admin'), createLayout);
router.patch('/:id/layouts/:layoutId',         authenticate, authorise('admin'), updateLayout);
router.delete('/:id/layouts/:layoutId',        authenticate, authorise('admin'), deleteLayout);

module.exports = router;
