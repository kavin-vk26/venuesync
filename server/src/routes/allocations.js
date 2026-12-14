const express = require('express');
const { authenticate, authorise } = require('../middleware/auth');
const {
  listAssignments, getManagerAssignments, assignManager,
  removeAssignment, getWorkloadSummary, getAreaOverview,
} = require('../controllers/allocationsController');

const router = express.Router();

// Admin-only: view all assignments and workload
router.get('/',                    authenticate, authorise('admin'), listAssignments);
router.get('/workload',            authenticate, authorise('admin'), getWorkloadSummary);

// Admin can get any manager's assignments; ops manager can get their own
router.get('/manager/:managerId',  authenticate, authorise('admin', 'operations_manager'), getManagerAssignments);
router.get('/my-areas',            authenticate, authorise('operations_manager'), getManagerAssignments);

// Admin only: assign / remove
router.post('/',      authenticate, authorise('admin'), assignManager);
router.delete('/:id', authenticate, authorise('admin'), removeAssignment);

// Area detail — ops manager or admin
router.get('/area/:spaceId', authenticate, authorise('admin', 'operations_manager'), getAreaOverview);

module.exports = router;
