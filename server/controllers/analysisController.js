const { db } = require('../firebase');
const { GoogleGenAI } = require("@google/genai");

exports.generateAnalysis = async (req, res) => {
    const { matchId } = req.params;
    const { timepoint } = req.body; // 'HT' or 'FT'

    try {
        // 1. Fetch Match
        const matchDoc = await db.collection('matches').doc(matchId).get();
        if (!matchDoc.exists) return res.status(404).json({ error: 'Match not found' });
        const match = matchDoc.data();

        // 2. Fetch Events
        const eventsSnapshot = await db.collection('events')
            .where('match_id', '==', matchId)
            .get();

        let events = [];
        eventsSnapshot.forEach(doc => events.push(doc.data()));

        // Sort by timestamp/minute in memory (avoids needing a composite index in Firestore)
        events.sort((a, b) => {
            if (a.minute !== b.minute) return a.minute - b.minute;
            return a.second - b.second;
        });

        // Filter for HT if needed
        if (timepoint === 'HT') {
            events = events.filter(e => e.minute <= 45 + 5);
        }

        // 3. Aggregate Data
        const stats = {
            [match.team_a]: { shots: 0, passes: 0, fouls: 0, goals: 0, ball_won: 0, ball_lost: 0 },
            [match.team_b]: { shots: 0, passes: 0, fouls: 0, goals: 0, ball_won: 0, ball_lost: 0 }
        };

        events.forEach(e => {
            const team = e.team === 'A' ? match.team_a : match.team_b;
            if (!stats[team]) return;

            if (e.action_type.includes('Shot') || e.action_type === 'Goal') stats[team].shots++;
            if (e.action_type === 'Goal') stats[team].goals++;
            if (e.action_type === 'Pass') stats[team].passes++;
            if (e.action_type === 'Foul') stats[team].fouls++;
            if (e.action_type === 'Ball Won') stats[team].ball_won++;
            if (e.action_type === 'Ball Lost') stats[team].ball_lost++;
        });

        // 4. Select Prompt
        let prompt = '';
        const statsJson = JSON.stringify(stats, null, 2);

        // Key events log (simplified for prompt)
        const keyEventsLog = events
            .filter(e => ['Goal', 'Card', 'Shot On Target'].includes(e.action_type))
            .map(e => `${e.minute}': ${e.action_type} by ${e.team} (Player #${e.player_id || '?'})`)
            .join('\n');

        if (timepoint === 'HT') {
            prompt = `
            You are a football tactical analyst.
            Analyze first-half match data for ${match.team_a} vs ${match.team_b}.

            Data:
            ${statsJson}

            Key Events:
            ${keyEventsLog}

            Output:
            - Momentum analysis
            - Tactical strengths
            - Weak areas
            - Suggested changes for second half

            Format the response in Markdown. 
            Do NOT repeat the provided data snippets or JSON in your output. Start directly with the analysis.
            `;
        } else {
            prompt = `
            You are a professional football performance analyst.
            Analyze full match event data for ${match.team_a} vs ${match.team_b}.

            Data:
            ${statsJson}

            Key Events:
            ${keyEventsLog}

            Generate:
            - Tactical summary
            - Team comparison
            - Key performers
            - Areas to improve
            - Match momentum narrative

            Format the response in Markdown.
            Do NOT repeat the provided data snippets or JSON in your output. Start directly with the analysis.
            `;
        }

        // 5. Call AI API (Using GoogleGenAI)
        const apiKey = process.env.AI_API_KEY;
        const ai = new GoogleGenAI({ apiKey });

        console.log("Calling Gemini 2.5 Flash Lite...");
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash-lite",
            contents: [{ parts: [{ text: prompt }] }],
        });

        // Extract text safely. The library returns an object, usually .text() or structure access.
        // User snippet used response.text, but my test failed with response.text is not a function.
        // Usually it's response.response.text(), or response.candidates[0].content...
        // Wait, the user snippet said `console.log(response.text)`. Maybe it's a property?
        // My test error was `response.text is not a function`.
        // If it's a property `response.text`, I should use that.
        // Let's assume response.text property (as per user snippet) but handle safety.

        let analysisText = "";
        if (typeof response.text === 'function') {
            analysisText = response.text();
        } else if (response.text) {
            analysisText = response.text;
        } else if (response.candidates && response.candidates[0] && response.candidates[0].content) {
            // Fallback to manual structure
            analysisText = response.candidates[0].content.parts[0].text;
        } else {
            console.log("Unknown response structure:", JSON.stringify(response));
            analysisText = "Analysis generated but format unreadable.";
        }

        // 6. Save Report
        await db.collection('analysis_reports').add({
            match_id: matchId,
            type: timepoint,
            content: analysisText,
            timestamp: new Date()
        });

        res.json({ report: analysisText, stats });

    } catch (error) {
        console.error('Analysis generation failed:', error);
        res.status(500).json({ error: 'Failed to generate analysis' });
    }
};
