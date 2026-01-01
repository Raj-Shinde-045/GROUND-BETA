const express = require('express');
const router = express.Router();
const eventController = require('../controllers/eventController');

router.post('/', eventController.logEvent);
router.get('/:matchId', eventController.getMatchEvents);
router.delete('/:eventId', eventController.deleteEvent);

module.exports = router;
