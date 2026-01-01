const { db } = require('../firebase');

exports.logEvent = async (req, res) => {
    const { match_id, player_id, team, action_type, zone, minute, second, linked_event_id } = req.body;

    if (!match_id || !team || !action_type || minute === undefined || second === undefined) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    try {
        const eventData = {
            match_id,
            player_id: player_id || null,
            team,
            action_type,
            zone: zone || null,
            minute,
            second,
            linked_event_id: linked_event_id || null,
            timestamp: new Date()
        };

        // Add document to 'events' collection
        const docRef = await db.collection('events').add(eventData);

        // If bidirectional linking was requested (updating the previous event to point to this new one)
        if (linked_event_id) {
            await db.collection('events').doc(linked_event_id).update({
                linked_event_id: docRef.id
            });
        }

        res.status(201).json({ event_id: docRef.id, message: 'Event logged' });
    } catch (error) {
        console.error('Error logging event:', error);
        res.status(500).json({ error: 'Failed to log event' });
    }
};

exports.getMatchEvents = async (req, res) => {
    const { matchId } = req.params;
    try {
        const snapshot = await db.collection('events')
            .where('match_id', '==', matchId)
            .get();

        const events = [];
        snapshot.forEach(doc => {
            events.push({ event_id: doc.id, ...doc.data() });
        });

        // Sort in memory by timestamp
        events.sort((a, b) => {
            // Firestore timestamps objects, or Date objects?
            // If stored as Date, it's automatic. If serverTimestamp, it might be null initially (but we use new Date()).
            // new Date() saves as Firestore Timestamp usually.
            const tA = a.timestamp && a.timestamp.toDate ? a.timestamp.toDate() : new Date(a.timestamp);
            const tB = b.timestamp && b.timestamp.toDate ? b.timestamp.toDate() : new Date(b.timestamp);
            return tA - tB;
        });

        res.json(events);
    } catch (error) {
        console.error('Error fetching events:', error);
        res.status(500).json({ error: 'Failed to fetch events' });
    }
};

exports.deleteEvent = async (req, res) => {
    const { eventId } = req.params;
    try {
        await db.collection('events').doc(eventId).delete();
        res.json({ message: 'Event deleted' });
    } catch (error) {
        console.error('Error deleting event:', error);
        res.status(500).json({ error: 'Failed to delete event' });
    }
};
