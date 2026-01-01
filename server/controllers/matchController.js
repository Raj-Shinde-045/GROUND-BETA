const { db } = require('../firebase');

exports.createMatch = async (req, res) => {
    const { team_a, team_b, players_a, players_b } = req.body;

    if (!team_a || !team_b) {
        return res.status(400).json({ error: 'Team names required' });
    }

    try {
        // 1. Create Match Document
        const matchRef = db.collection('matches').doc(); // Auto-ID
        const matchId = matchRef.id;

        await matchRef.set({
            match_id: matchId, // Store ID inside doc too for ease
            team_a,
            team_b,
            status: 'FIRST_HALF',
            created_at: new Date()
        });

        // 2. Create Player Documents
        const batch = db.batch();

        const addPlayers = (players, team) => {
            if (!players) return;
            players.forEach(p => {
                const playerRef = db.collection('players').doc();
                batch.set(playerRef, {
                    player_id: playerRef.id,
                    match_id: matchId,
                    name: p.name,
                    number: p.number,
                    team: team
                });
            });
        };

        addPlayers(players_a, 'A');
        addPlayers(players_b, 'B');

        await batch.commit();

        res.status(201).json({ message: 'Match created', match_id: matchId });
    } catch (error) {
        console.error('Error creating match:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

exports.getMatchStatus = async (req, res) => {
    const { matchId } = req.params;
    try {
        const doc = await db.collection('matches').doc(matchId).get();
        if (!doc.exists) {
            return res.status(404).json({ error: 'Match not found' });
        }
        res.json(doc.data());
    } catch (error) {
        console.error('Error fetching match:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

exports.updateMatchStatus = async (req, res) => {
    const { matchId } = req.params;
    const { status } = req.body;

    try {
        await db.collection('matches').doc(matchId).update({ status });
        res.json({ message: 'Match status updated', status });
    } catch (error) {
        console.error('Error updating status:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

exports.getMatchPlayers = async (req, res) => {
    const { matchId } = req.params;
    try {
        const snapshot = await db.collection('players').where('match_id', '==', matchId).get();
        const players = [];
        snapshot.forEach(doc => players.push(doc.data()));
        res.json(players);
    } catch (error) {
        console.error('Error fetching players:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

exports.simulateMatchEvents = async (req, res) => {
    const { matchId } = req.params;
    const { minutes } = req.body; // Target minute (45 or 90)

    try {
        // 1. Fetch Players
        const playersSnapshot = await db.collection('players').where('match_id', '==', matchId).get();
        const players = [];
        playersSnapshot.forEach(doc => players.push(doc.data()));

        if (players.length === 0) return res.status(400).json({ error: 'No players found to simulate events for' });

        const batch = db.batch();
        let eventCount = 0;

        // 2. Simulate Loop
        for (let m = 1; m <= minutes; m++) {
            // Chance of event per minute
            if (Math.random() > 0.3) { // 70% chance of event
                const player = players[Math.floor(Math.random() * players.length)];
                const actionRoll = Math.random();
                let action = 'Pass';

                if (actionRoll > 0.95) action = 'Goal';
                else if (actionRoll > 0.85) action = 'Shot On Target';
                else if (actionRoll > 0.80) action = 'Shot Off Target';
                else if (actionRoll > 0.70) action = 'Foul';
                else if (actionRoll > 0.60) action = 'Interception';
                else if (actionRoll > 0.50) action = 'Tackle';

                // Create Event Ref
                const eventRef = db.collection('events').doc();
                batch.set(eventRef, {
                    match_id: matchId,
                    player_id: player.player_id,
                    team: player.team,
                    action_type: action,
                    minute: m,
                    second: Math.floor(Math.random() * 60),
                    timestamp: new Date()
                });
                eventCount++;
            }
        }

        await batch.commit();

        res.json({ message: `Simulated ${eventCount} events up to minute ${minutes}` });

    } catch (error) {
        console.error('Simulation failed:', error);
        res.status(500).json({ error: 'Simulation failed' });
    }
};
