const express = require('express');
const { authenticate, authorise } = require('../middleware/auth');
const { getCalendar } = require('../controllers/calendarController');
const { getDashboard, getOrganiserDashboard } = require('../controllers/dashboardController');
const { listPublicEvents } = require('../controllers/publicController');
const { listUsers, createUser, updateUser } = require('../controllers/usersController');

const calendarRouter  = express.Router();
const dashboardRouter = express.Router();
const publicRouter    = express.Router();
const usersRouter     = express.Router();

calendarRouter.get('/', authenticate, getCalendar);

dashboardRouter.get('/',          authenticate, authorise('admin', 'operations_manager'), getDashboard);
dashboardRouter.get('/organiser', authenticate, authorise('organiser'), getOrganiserDashboard);

publicRouter.get('/events', listPublicEvents);

usersRouter.get('/',      authenticate, authorise('admin'), listUsers);
usersRouter.post('/',     authenticate, authorise('admin'), createUser);
usersRouter.patch('/:id', authenticate, authorise('admin'), updateUser);

module.exports = { calendarRouter, dashboardRouter, publicRouter, usersRouter };
