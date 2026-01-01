import { GoogleGenerativeAI } from "@google/generative-ai";

// Initialize Gemini
// Note: In a real production app, calling AI from client exposes the key.
// But for this "Local/Client-Only" requirement, it is acceptable.
const genAI = new GoogleGenerativeAI(import.meta.env.VITE_AI_API_KEY || '');

export const getMatchAnalysis = async (
    matchData: any,
    events: any[],
    _type: 'HT' | 'FT' | 'LIVE',
    perspective: 'HOME' | 'AWAY' | 'NEUTRAL' | null = 'NEUTRAL'
) => {
    try {
        console.log("🤖 AI Service: Initializing gemini-2.5-flash-lite...");
        // Switching to verified available model
        const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash-lite" });

        const myTeam = perspective === 'HOME' ? matchData.team_a : (perspective === 'AWAY' ? matchData.team_b : 'Neutral');
        const opponent = perspective === 'HOME' ? matchData.team_b : (perspective === 'AWAY' ? matchData.team_a : 'Neutral');

        let perspectiveInstruction = "";
        if (perspective && perspective !== 'NEUTRAL') {
            perspectiveInstruction = `
            CRITICAL INSTRUCTION: You are the Performance Analyst specifically for ${myTeam}. 
            Your analysis must be framed from ${myTeam}'s perspective.
            - What did WE (${myTeam}) do well?
            - What did WE do poorly?
            - How did the opponent (${opponent}) hurt us?
            - What should WE change?
            Refer to ${myTeam} as "we" or "${myTeam}" and the opponent as "${opponent}".
            Be constructive but brutally honest about our performance.
            `;
        } else {
            perspectiveInstruction = "Provide a neutral, unbiased tactical analysis for both teams.";
        }

        // Format events for clearer AI understanding and token efficiency
        const eventSummary = events.slice(0, 300).map(e =>
            `[${e.minute}'${e.second < 10 ? '0' : ''}${e.second}] ${e.team === 'A' ? matchData.team_a : matchData.team_b} ${e.player_position ? `(${e.player_position})` : ''} ${e.player_name || e.player_id || 'Team'}: ${e.action_type} ${e.outcome ? `(${e.outcome})` : ''}`
        ).join('\n');

        let specificPrompt = "";

        if (_type === 'HT') {
            specificPrompt = `
            Provide a HALF-TIME Report with:
            1. First Half Summary: Concise overview of the first 45 minutes.
            2. Tactical Observations: Strengths, weaknesses, and where the battle is being won/lost.
            3. Standout Players (First Half): Who is making a difference?
            4. SECOND HALF ADJUSTMENTS: Crucial section. What specific tactical changes should be made?
            
            Focus on immediate impact and changes for the remaining 45 minutes. DO NOT give a "Final Verdict" as the game is still on.
            `;
        } else {
            specificPrompt = `
            Provide a FULL-TIME Match Report with:
            1. Executive Summary: The story of the match.
            2. Key Tactical Observations: Analysis of the entire 90 minutes.
            3. Standout Players: Best performers overall.
            4. Final Verdict: Closing thoughts on the result and performance.
            `;
        }

        const prompt = `
        Analyze this football match based on the provided event logs and stats.
        
        Data:
        - Score: ${matchData.team_a} ${matchData.score_a} - ${matchData.score_b} ${matchData.team_b}
        - Type: ${_type === 'HT' ? 'HALF-TIME' : 'FULL-TIME'}
        - Perspective: ${perspectiveInstruction}
        - Events:
        ${eventSummary}
        
        Notes:
        - 'Successful Pass' means the pass reached a teammate.
        - 'Failed Pass' means it was intercepted.
        - 'Card' events indicate disciplinary actions (Yellow/Red).
        - 'Substitution' indicates a tactical change.
        
        ${specificPrompt}
        
        Keep it concise, professional, and actionable. Do not hallucinate events not in the log.
        `;

        const result = await model.generateContent(prompt);
        return result.response.text();
    } catch (error: any) {
        console.error("AI Analysis Failed:", error);

        if (error.status === 429 || error.message?.includes('429')) {
            return "## ⏳ AI Analysis Limit Reached\n\nGoogle Gemini Free Tier quota exceeded. Please wait a minute and try again.";
        }

        return "## Analysis Unavailable\n\nCould not generate analysis at this time. Please check your internet connection.";
    }
};

