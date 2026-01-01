const express = require('express');
const router = express.Router();
const matchController = require('../controllers/matchController');
const analysisController = require('../controllers/analysisController');

router.post('/', matchController.createMatch);
router.get('/:matchId', matchController.getMatchStatus);
router.put('/:matchId/status', matchController.updateMatchStatus);
router.get('/:matchId/players', matchController.getMatchPlayers);
router.post('/:matchId/analysis', analysisController.generateAnalysis);
router.post('/:matchId/simulate', matchController.simulateMatchEvents);

module.exports = router;
