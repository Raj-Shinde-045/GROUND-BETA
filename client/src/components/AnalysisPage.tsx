import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
// @ts-ignore
import html2pdf from 'html2pdf.js';
import { db } from '../lib/firebase';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { getMatchAnalysis } from '../lib/gemini';
import { ResponsiveContainer, BarChart, Bar, XAxis, Tooltip, Cell } from 'recharts';

interface Stats {
    [team: string]: {
        goals: number;
        shots: number;
        passes: number;
        fouls: number;
        ball_won: number;
        ball_lost: number;
        [key: string]: number;
    }
}

type Perspective = 'HOME' | 'AWAY' | 'NEUTRAL' | null;

const AnalysisPage = () => {
    const { matchId } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const contentRef = useRef<HTMLDivElement>(null);

    const [perspective, setPerspective] = useState<Perspective>(null);
    const [matchData, setMatchData] = useState<any>(null);

    // Get analysis type from location state (default to LIVE or HT/FT)
    const analysisType = location.state?.type || 'LIVE'; // 'HT', 'FT', 'LIVE'

    const [report, setReport] = useState<string | null>(null);
    const [stats, setStats] = useState<Stats | null>(null);
    const [loading, setLoading] = useState(false); // Start false to show selection first

    useEffect(() => {
        const fetchBaseData = async () => {
            if (!matchId) return;
            const matchDoc = await getDoc(doc(db, 'matches', matchId));
            if (matchDoc.exists()) {
                setMatchData(matchDoc.data());
            }
        };
        fetchBaseData();
    }, [matchId]);

    const handleStartAnalysis = async (selectedPerspective: Perspective) => {
        setPerspective(selectedPerspective);
        setLoading(true);

        if (!matchId || !matchData) return;

        try {
            // 1. Fetch Events & Players
            const eventsQuery = query(collection(db, 'events'), where('match_id', '==', matchId));
            const playersQuery = query(collection(db, 'players'), where('match_id', '==', matchId));

            const [eventsSnapshot, playersSnapshot] = await Promise.all([
                getDocs(eventsQuery),
                getDocs(playersQuery)
            ]);

            const events: any[] = [];
            eventsSnapshot.forEach(doc => events.push(doc.data()));

            // Create Player Map (ID -> {Name, Position})
            const playerMap: Record<string, { name: string, position: string }> = {};
            playersSnapshot.forEach(doc => {
                const p = doc.data();
                playerMap[doc.id] = { name: p.name, position: p.position || '' };
            });

            // Enrich Events with Player Names & Positions
            const enrichedEvents = events.map(e => {
                const player = playerMap[e.player_id];
                const playerName = player ? player.name : `Player ${e.player_id?.substring(0, 5)}...`;
                const playerPos = player ? player.position : '';
                return {
                    ...e,
                    player_name: playerName,
                    player_position: playerPos
                };
            });

            // 2. Calculate Stats (Client-Side)
            const newStats: Stats = {
                'A': { goals: 0, shots: 0, passes: 0, fouls: 0, ball_won: 0, ball_lost: 0 },
                'B': { goals: 0, shots: 0, passes: 0, fouls: 0, ball_won: 0, ball_lost: 0 }
            };

            let scoreA = 0;
            let scoreB = 0;

            events.forEach(e => {
                const t = e.team; // 'A' or 'B'
                if (!newStats[t]) return;

                if (e.action_type === 'Goal') { newStats[t].goals++; if (t === 'A') scoreA++; else scoreB++; }
                // Loose matching for shots
                if (e.action_type.includes('Shot') || e.action_type === 'Goal') newStats[t].shots++;

                // Pass Logic
                if (e.action_type === 'Pass' || e.action_type === 'Through Ball' || e.action_type.includes('Successful Pass')) newStats[t].passes++;

                if (e.action_type === 'Foul') newStats[t].fouls++;
                if (e.action_type === 'Ball Won' || e.action_type === 'Interception' || e.action_type.includes('Failed Pass')) newStats[t].ball_won++;
                if (e.action_type === 'Ball Lost') newStats[t].ball_lost++;
            });

            setStats(newStats);

            // 3. Generate AI Analysis (Directly from Client)
            const enrichedMatchData = { ...matchData, score_a: scoreA, score_b: scoreB };
            // Pass enrichedEvents instead of raw events
            const aiReport = await getMatchAnalysis(enrichedMatchData, enrichedEvents, analysisType, selectedPerspective);
            setReport(aiReport);

        } catch (error) {
            console.error("Failed to generate report", error);
            setReport("Error generating analysis. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    const handleDownloadPDF = () => {
        if (!contentRef.current) return;
        const element = contentRef.current;
        const opt = {
            margin: 10,
            filename: `Match_Analysis_${analysisType}_${matchId}.pdf`,
            image: { type: 'jpeg' as const, quality: 1.0 },
            html2canvas: { scale: 4, useCORS: true, letterRendering: true },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' as const }
        };
        html2pdf().set(opt).from(element).save();
    };

    // Helpers to access stats safely
    const teams = matchData ? [matchData.team_a, matchData.team_b] : [];
    const teamA = teams[0] || 'Team A';
    const teamB = teams[1] || 'Team B';
    const statsA = stats ? stats['A'] : null;
    const statsB = stats ? stats['B'] : null;

    // SELECTION SCREEN
    if (!perspective && !loading && !report) {
        return (
            <div style={{ minHeight: '100vh', background: '#0F172A', color: 'white', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
                <h1 style={{ marginBottom: '40px', fontSize: '2em', textAlign: 'center' }}>Who are you analysing for?</h1>

                <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', justifyContent: 'center' }}>
                    {matchData && (
                        <>
                            <button onClick={() => handleStartAnalysis('HOME')} style={selectionBtnStyle}>
                                <div style={{ fontSize: '2em' }}>🛡️</div>
                                {matchData.team_a}
                            </button>

                            <button onClick={() => handleStartAnalysis('AWAY')} style={selectionBtnStyle}>
                                <div style={{ fontSize: '2em' }}>⚔️</div>
                                {matchData.team_b}
                            </button>
                        </>
                    )}
                    <button onClick={() => handleStartAnalysis('NEUTRAL')} style={{ ...selectionBtnStyle, background: '#334155' }}>
                        <div style={{ fontSize: '2em' }}>⚖️</div>
                        Neutral / General
                    </button>
                </div>
                <button onClick={() => navigate(-1)} style={{ marginTop: '40px', background: 'transparent', border: 'none', color: '#64748B', cursor: 'pointer' }}>Cancel</button>
            </div>
        );
    }

    return (
        <div style={{ padding: '0px', minHeight: '100vh', background: 'transparent', color: 'white', fontFamily: 'var(--font-main)' }}>

            {/* Header / Nav */}
            <div className="glass-panel" style={{ margin: '20px', padding: '15px 20px', borderRadius: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <button
                    className="btn"
                    style={{ background: 'rgba(255,255,255,0.05)', color: '#94A3B8', border: '1px solid rgba(255,255,255,0.1)' }}
                    onClick={() => navigate(`/match/${matchId}`)}
                >
                    ← Back
                </button>
                <div style={{ textAlign: 'center' }}>
                    <h1 style={{ margin: 0, fontSize: '1.5em', textTransform: 'uppercase', letterSpacing: '2px', background: 'linear-gradient(90deg, #FCD34D 0%, #F59E0B 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', fontWeight: 'bold' }}>
                        {analysisType === 'HT' ? 'Half-Time Report' : analysisType === 'FT' ? 'Full-Time Report' : 'Match Analysis'}
                    </h1>
                    <div style={{ fontSize: '0.9em', color: '#94A3B8', marginTop: '5px' }}>
                        Perspective: <span style={{ color: '#FCD34D' }}>{perspective === 'HOME' ? teamA : perspective === 'AWAY' ? teamB : 'Neutral'}</span>
                    </div>
                </div>

                {/* PDF Download Button */}
                <button
                    className="btn"
                    style={{ background: 'linear-gradient(135deg, #3B82F6 0%, #2563EB 100%)', display: 'flex', alignItems: 'center', gap: '5px', border: 'none', color: 'white', cursor: loading ? 'not-allowed' : 'pointer', boxShadow: '0 4px 15px rgba(59, 130, 246, 0.4)' }}
                    onClick={handleDownloadPDF}
                    disabled={loading}
                >
                    <span>📥</span> Download
                </button>
            </div>

            {loading ? (
                <div style={{ textAlign: 'center', padding: '100px 20px' }}>
                    <div style={{ fontSize: '4em', animation: 'spin 2s linear infinite', textShadow: '0 0 30px rgba(252, 211, 77, 0.5)' }}>⚽</div>
                    <h2 style={{ marginTop: '20px', color: '#CBD5E1', fontSize: '2em' }}>Analysing Match Data...</h2>
                    <p style={{ color: '#64748B' }}>Generating sophisticated insights for {perspective === 'NEUTRAL' ? 'everyone' : (perspective === 'HOME' ? teamA : teamB)}.</p>
                </div>
            ) : (
                <div ref={contentRef} style={{ maxWidth: '1200px', margin: '20px auto', display: 'flex', flexDirection: 'column', gap: '20px', padding: '0 20px' }}>

                    {/* FLEX CONTAINER FOR STATS AND REPORT */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px' }}>

                        {/* LEFT COL: Stats */}
                        <div style={{ flex: '1 1 350px', display: 'flex', flexDirection: 'column', gap: '20px' }}>

                            {/* Score Card / Team Header */}
                            <div className="glass-panel" style={{ padding: '25px', textAlign: 'center' }}>
                                <div style={{ fontSize: '0.8em', color: '#94A3B8', marginBottom: '15px', textTransform: 'uppercase', letterSpacing: '2px' }}>Teams</div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div style={{ fontSize: '1.5em', fontWeight: 'bold', width: '40%' }}>{teamA}</div>
                                    <div style={{ fontSize: '2em', fontWeight: 'bold', color: '#FCD34D' }}>VS</div>
                                    <div style={{ fontSize: '1.5em', fontWeight: 'bold', width: '40%' }}>{teamB}</div>
                                </div>
                            </div>

                            {/* Stats Grid */}
                            {statsA && statsB && (
                                <div className="glass-panel" style={{ padding: '25px' }}>
                                    <div style={{ fontSize: '0.9em', color: '#94A3B8', marginBottom: '20px', textTransform: 'uppercase', letterSpacing: '1px', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '10px' }}>Key Metrics</div>

                                    <StatRow label="Goals" valA={statsA.goals} valB={statsB.goals} />
                                    <StatRow label="Shots" valA={statsA.shots} valB={statsB.shots} />
                                    <StatRow label="Passes" valA={statsA.passes} valB={statsB.passes} />
                                    <StatRow label="Fouls" valA={statsA.fouls} valB={statsB.fouls} />
                                    <StatRow label="Possession Won" valA={statsA.ball_won} valB={statsB.ball_won} />
                                </div>
                            )}

                            {/* VISUALIZATIONS */}
                            {statsA && statsB && (
                                <div className="glass-panel" style={{ padding: '25px', minHeight: '250px' }}>
                                    <div style={{ fontSize: '0.9em', color: '#94A3B8', marginBottom: '20px', textTransform: 'uppercase', letterSpacing: '1px' }}>Passes Momentum</div>
                                    <div style={{ width: '100%', height: 180 }}>
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={[
                                                { name: teamA, passes: statsA.passes },
                                                { name: teamB, passes: statsB.passes },
                                            ]}>
                                                <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} interval={0} tickLine={false} axisLine={false} />
                                                <Tooltip
                                                    contentStyle={{ backgroundColor: '#0F172A', border: '1px solid #334155', borderRadius: '8px', boxShadow: '0 4px 20px rgba(0,0,0,0.5)' }}
                                                    itemStyle={{ color: '#fff' }}
                                                    cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                                                />
                                                <Bar dataKey="passes" radius={[6, 6, 0, 0]}>
                                                    {
                                                        [statsA, statsB].map((_, index) => (
                                                            <Cell key={`cell-${index}`} fill={index === 0 ? '#60A5FA' : '#F472B6'} />
                                                        ))
                                                    }
                                                </Bar>
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* RIGHT COL: AI Report */}
                        <div className="glass-panel" style={{
                            flex: '999 1 600px',
                            padding: '40px',
                            background: 'rgba(30, 41, 59, 0.4)', // Slightly more transparent for text readablity contrast
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '15px', marginBottom: '30px', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '20px' }}>
                                <span style={{ fontSize: '2em', filter: 'drop-shadow(0 0 10px rgba(59, 130, 246, 0.5))' }}>🤖</span>
                                <div>
                                    <h2 style={{ margin: 0, fontSize: '1.8em', background: 'linear-gradient(90deg, #A5F3FC 0%, #3B82F6 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                                        AI Tactical Assessment
                                    </h2>
                                    <div style={{ fontSize: '0.9em', color: '#64748B' }}>Powered by Gemini 2.5 Flash Lite</div>
                                </div>
                            </div>

                            <div className="markdown-content" style={{ lineHeight: '1.8', color: '#E2E8F0', fontSize: '1.1em' }}>
                                <ReactMarkdown
                                    components={{
                                        h1: ({ ...props }) => <h3 style={{ color: '#fff', marginTop: '30px', borderBottom: '1px solid #333', paddingBottom: '10px' }} {...props} />,
                                        h2: ({ ...props }) => <h3 style={{ color: '#60A5FA', marginTop: '30px', fontSize: '1.4em' }} {...props} />,
                                        h3: ({ ...props }) => <h4 style={{ color: '#93C5FD', marginTop: '25px', fontSize: '1.2em' }} {...props} />,
                                        strong: ({ ...props }) => <b style={{ color: '#FCD34D' }} {...props} />,
                                        ul: ({ ...props }) => <ul style={{ paddingLeft: '20px', marginBottom: '20px', listStyleType: 'none' }} {...props} />,
                                        li: ({ ...props }) => <li style={{ marginBottom: '10px', paddingLeft: '15px', borderLeft: '2px solid rgba(59, 130, 246, 0.3)' }} {...props} />,
                                        p: ({ ...props }) => <p style={{ marginBottom: '15px' }} {...props} />,
                                    }}
                                >
                                    {report || ''}
                                </ReactMarkdown>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

// Simple Stat Row Component
const StatRow = ({ label, valA, valB }: { label: string, valA: number, valB: number }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', fontSize: '0.9em' }}>
        <div style={{ width: '30px', textAlign: 'center', fontWeight: 'bold', color: valA > valB ? '#4ADE80' : 'white' }}>{valA}</div>
        <div style={{ color: '#94A3B8', fontSize: '0.9em' }}>{label}</div>
        <div style={{ width: '30px', textAlign: 'center', fontWeight: 'bold', color: valB > valA ? '#4ADE80' : 'white' }}>{valB}</div>
    </div>
);

const selectionBtnStyle = {
    background: '#1E293B',
    border: '1px solid #334155',
    borderRadius: '16px',
    padding: '30px',
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    gap: '15px',
    width: '180px',
    cursor: 'pointer',
    color: 'white',
    fontSize: '1.2em',
    fontWeight: 'bold',
    transition: 'transform 0.2s',
};

export default AnalysisPage;
