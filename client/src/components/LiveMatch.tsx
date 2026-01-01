
import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { db } from '../lib/firebase';
import { collection, doc, getDoc, getDocs, addDoc, query, where, writeBatch, setDoc } from 'firebase/firestore';

interface Player {
    player_id: string;
    name: string;
    number: number;
    team: 'A' | 'B';
    position?: string;
    cards?: ('Yellow' | 'Red')[];
}

interface MatchData {
    team_a: string;
    team_b: string;
    status: string;
}

interface PendingAction {
    type: 'Pass' | 'Through Ball' | 'Corner' | 'Set Piece' | 'Substitution' | 'Card';
    sourcePlayer?: Player;
    subType?: string; // e.g. 'Penalty', 'Free Kick', 'Throw-in'
    stage?: 'SELECT_TYPE' | 'SELECT_PLAYER' | 'SELECT_OUTCOME';
    team?: 'A' | 'B';
}

const LiveMatch = () => {
    const { matchId } = useParams();
    const navigate = useNavigate();
    const [match, setMatch] = useState<MatchData | null>(null);
    const [players, setPlayers] = useState<Player[]>([]);
    const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);

    // New State for Advanced Flows
    const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
    const [showSubModal, setShowSubModal] = useState(false);
    const [subOutPlayer, setSubOutPlayer] = useState<Player | null>(null);
    const [newPlayerName, setNewPlayerName] = useState('');
    const [newPlayerNumber, setNewPlayerNumber] = useState('');
    const [isShooting, setIsShooting] = useState(false);

    // --- Advanced Timer State ---
    const [timer, setTimer] = useState(0);
    const [isRunning, setIsRunning] = useState(false);
    const [matchPhase, setMatchPhase] = useState<'FIRST_HALF' | 'HT' | 'SECOND_HALF' | 'FT'>('FIRST_HALF');
    const [stoppageTime, setStoppageTime] = useState(0); // Minutes added
    const [isStoppageAdded, setIsStoppageAdded] = useState(false);

    // Refs for interval and persistence
    const timerRef = useRef<any>(null);
    const persistenceKey = `match_state_${matchId} `;

    // --- 1. Load Persistence on Mount ---
    useEffect(() => {
        const savedState = localStorage.getItem(persistenceKey);
        if (savedState) {
            const parsed = JSON.parse(savedState);
            setTimer(parsed.timer);
            setMatchPhase(parsed.matchPhase);
            setStoppageTime(parsed.stoppageTime);
            setIsStoppageAdded(parsed.isStoppageAdded);
            // Don't auto-run on reload to avoid confusion, let user start
            setIsRunning(false);
        }
    }, [matchId]);

    // --- 2. Save Persistence on Change ---
    useEffect(() => {
        if (!matchId) return;
        const state = { timer, matchPhase, stoppageTime, isStoppageAdded };
        localStorage.setItem(persistenceKey, JSON.stringify(state));
    }, [timer, matchPhase, stoppageTime, isStoppageAdded, matchId]);

    // --- 3. Fetch Data (Direct from Firestore) ---
    useEffect(() => {
        console.log("🚀 LiveMatch Loaded - Version 1.2 (Client-Only Fixes)");
        const fetchData = async () => {
            if (!matchId) return;
            try {
                // Fetch Match
                const matchDoc = await getDoc(doc(db, 'matches', matchId));
                if (matchDoc.exists()) {
                    setMatch(matchDoc.data() as MatchData);
                }

                // Fetch Players
                const playersQ = query(collection(db, 'players'), where('match_id', '==', matchId));
                const playersSnapshot = await getDocs(playersQ);
                const fetchedPlayers = playersSnapshot.docs.map(d => ({ player_id: d.id, ...d.data() } as Player));
                setPlayers(fetchedPlayers);
            } catch (e) {
                console.error("Error fetching data:", e);
            }
        };
        fetchData();
    }, [matchId]);

    // --- 4. Timer Logic Loop ---
    useEffect(() => {
        if (isRunning) {
            timerRef.current = setInterval(() => {
                setTimer(prev => {
                    const nextTime = prev + 1;

                    // -- Check First Half End (45:00) --
                    if (matchPhase === 'FIRST_HALF') {
                        const limit = (45 * 60) + (isStoppageAdded ? stoppageTime * 60 : 0);
                        // Hard stop if we hit the limit
                        if (isStoppageAdded && nextTime >= limit) {
                            setIsRunning(false);
                            setMatchPhase('HT');
                            return limit;
                        }
                        // Pause at 45:00 if no stoppage added yet
                        if (!isStoppageAdded && nextTime >= 45 * 60) {
                            setIsRunning(false);
                            return 45 * 60;
                        }
                    }

                    // -- Check Full Time End (90:00) --
                    if (matchPhase === 'SECOND_HALF') {
                        const limit = (90 * 60) + (isStoppageAdded ? stoppageTime * 60 : 0);
                        if (isStoppageAdded && nextTime >= limit) {
                            setIsRunning(false);
                            setMatchPhase('FT');
                            return limit;
                        }
                        if (!isStoppageAdded && nextTime >= 90 * 60) {
                            setIsRunning(false);
                            return 90 * 60;
                        }
                    }

                    return nextTime;
                });
            }, 1000); // Normal speed
        } else {
            clearInterval(timerRef.current);
        }
        return () => clearInterval(timerRef.current);
    }, [isRunning, matchPhase, stoppageTime, isStoppageAdded]);

    // --- Handlers ---

    const handleStoppageInput = () => {
        const input = window.prompt("Enter Stoppage Time (minutes):", "3");
        if (input !== null) {
            const mins = parseInt(input) || 0;
            setStoppageTime(mins);
            setIsStoppageAdded(true);
            setIsRunning(true); // Resume to play out the added time
        }
    };

    const startSecondHalf = () => {
        setTimer(45 * 60); // Reset to 45:00
        setMatchPhase('SECOND_HALF');
        setStoppageTime(0);
        setIsStoppageAdded(false);
        setIsRunning(true);
    };

    const formatTime = (totalSeconds: number) => {
        const min = Math.floor(totalSeconds / 60);
        const sec = totalSeconds % 60;
        let display = `${min < 10 ? '0' : ''}${min}:${sec < 10 ? '0' : ''}${sec} `;

        // Show +Stoppage visual
        if (matchPhase === 'FIRST_HALF' && totalSeconds > 45 * 60) {
            const extra = Math.floor((totalSeconds - 45 * 60) / 60);
            const extraSec = (totalSeconds - 45 * 60) % 60;
            display = `45:00 + ${extra}:${extraSec < 10 ? '0' : ''}${extraSec} `;
        }
        if (matchPhase === 'SECOND_HALF' && totalSeconds > 90 * 60) {
            const extra = Math.floor((totalSeconds - 90 * 60) / 60);
            const extraSec = (totalSeconds - 90 * 60) % 60;
            display = `90:00 + ${extra}:${extraSec < 10 ? '0' : ''}${extraSec} `;
        }
        return display;
    };

    // --- Advanced Flow Logic ---

    // 1. Unified Event Logger (Internal)
    const commitEvent = async (actionType: string, player: Player | null, detail: any = {}) => {
        if (!matchId) return;

        const timestamp = new Date();
        const minute = Math.floor(timer / 60);
        const second = timer % 60;

        const eventData = {
            match_id: matchId,
            action_type: actionType,
            player_id: player?.player_id || null,
            team: player?.team || null,
            minute,
            second,
            timestamp,
            ...detail
        };

        // Optimistic UI (We don't really 'show' the log instantly in this view, but we fire and forget)
        try {
            await addDoc(collection(db, 'events'), eventData);
            console.log('Event Logged:', actionType, detail);
        } catch (e) {
            console.error('Error logging event:', e);
        }
    };

    // 2. Handle Action Button Clicks
    const initiateAction = (actionType: string) => {
        if (!selectedPlayer && actionType !== 'Substitution' && actionType !== 'Corner' && actionType !== 'Throw-in') {
            alert('Please select a player first.');
            return;
        }

        if (actionType === 'Pass' || actionType === 'Through Ball') {
            setPendingAction({ type: actionType as any, sourcePlayer: selectedPlayer! });
            // Don't log yet, wait for receiver selection
            return;
        }

        if (actionType === 'Card') {
            // Toggle Card options? Or just set pending to Card and ask color
            setPendingAction({ type: 'Card', sourcePlayer: selectedPlayer! });
            return;
        }

        if (actionType === 'Substitution') {
            setSubOutPlayer(selectedPlayer); // Pre-select player to sub out if one is selected
            setShowSubModal(true);
            return;
        }

        if (actionType === 'Set Piece' || actionType === 'Throw-in') {
            // Should not be called directly from main grid anymore, but safe to keep or ignore
            // The side buttons set specific state now.
            return;
        }

        if (actionType === 'Goal') {
            commitEvent('Goal', selectedPlayer);
            // Maybe reset positions or show confetti?
            return;
        }

        // Standard one-off events (Tackle, Interception, etc.)
        commitEvent(actionType, selectedPlayer);
        setSelectedPlayer(null); // Reset selection
        setPendingAction(null);
    };

    // 3. Handle Selecting a Player (The Driver of the UI)
    const handlePlayerClick = (p: Player) => {
        // A. Set Piece Flow (Select Player Stage)
        if (pendingAction?.type === 'Set Piece' && pendingAction.stage === 'SELECT_PLAYER') {
            if (p.team !== pendingAction.team) {
                alert(`Please select a player from Team ${pendingAction.team}`);
                return;
            }
            setPendingAction({ ...pendingAction, sourcePlayer: p, stage: 'SELECT_OUTCOME' });
            setSelectedPlayer(null);
            return;
        }

        // B. Corner Flow
        if (pendingAction?.type === 'Corner' && !pendingAction.sourcePlayer) {
            commitEvent('Corner', p);
            setPendingAction(null);
            setSelectedPlayer(null);
            return;
        }

        // B. If PASSING / THROUGH BALL -> This click is the RECEIVER
        if ((pendingAction?.type === 'Pass' || pendingAction?.type === 'Through Ball') && pendingAction.sourcePlayer) {
            const passer = pendingAction.sourcePlayer;
            const receiver = p;
            const isSameTeam = passer.team === receiver.team;

            if (isSameTeam) {
                commitEvent('Successful ' + pendingAction.type, passer, {
                    receiver_id: receiver.player_id,
                    receiver_name: receiver.name
                });
            } else {
                commitEvent('Failed ' + pendingAction.type, passer, {
                    interceptor_id: receiver.player_id,
                    interceptor_name: receiver.name,
                    outcome: 'Interception'
                });
            }

            // Completion -> Reset
            setPendingAction(null);
            setSelectedPlayer(receiver); // Auto-select the receiver for next action flow?
            return;
        }

        // C. Standard Selection
        setSelectedPlayer(p);

        // Mobile Auto-Scroll logic (existing)
        // Mobile Auto-Scroll logic
        if (isMobile) {
            setMobileTab('MATCH');
            setTimeout(() => {
                const actionsSection = document.getElementById('actions-section');
                if (actionsSection) {
                    actionsSection.scrollIntoView({ behavior: 'smooth' });
                }
            }, 100);
        }
    };

    const handleCardSelection = (color: 'Yellow' | 'Red') => {
        if (!pendingAction?.sourcePlayer) return;
        const p = pendingAction.sourcePlayer;

        commitEvent('Card', p, { card_type: color });

        // Update Local State for Visuals
        const updatedPlayers = players.map(pl => {
            if (pl.player_id === p.player_id) {
                const currentCards = pl.cards || [];
                return { ...pl, cards: [...currentCards, color] };
            }
            return pl;
        });
        setPlayers(updatedPlayers);

        setPendingAction(null);
        setSelectedPlayer(null);
    };

    const performSubstitution = async () => {
        if (!subOutPlayer || !newPlayerName || !newPlayerNumber) return;

        // 1. Log Sub Event
        commitEvent('Substitution', subOutPlayer, {
            player_in: newPlayerName,
            player_out: subOutPlayer.name
        });

        // 2. Update DB Player Record (Ideally replace the doc or update it)
        // For simplicity in this "Live" view, we will just update local state and maybe DB
        // Ideally we create a NEW player doc for the sub and 'deactivate' the old one or just swap metadata.
        // Let's swap metadata in place for the slot (easier for UI) or add to list.
        // User said "show list of that team and edit option".
        // Let's replace the player in the array with the new one.

        // Let's creating a NEW player doc is safer for unique IDs in Analysis.
        try {
            // Create new player doc
            const newPlayerRef = doc(collection(db, 'players'));
            await setDoc(newPlayerRef, {
                match_id: matchId,
                name: newPlayerName,
                number: parseInt(newPlayerNumber),
                team: subOutPlayer.team,
                position: subOutPlayer.position // Inherit position?
            });

            // Update local list with REAL new ID
            const realUpdatedPlayers = players.map(p => {
                if (p.player_id === subOutPlayer.player_id) {
                    return {
                        ...p,
                        player_id: newPlayerRef.id, // Swapped ID
                        name: newPlayerName,
                        number: parseInt(newPlayerNumber),
                        cards: []
                    };
                }
                return p;
            });
            setPlayers(realUpdatedPlayers);

        } catch (e) { console.error(e); }

        setShowSubModal(false);
        setSubOutPlayer(null);
        setNewPlayerName('');
        setNewPlayerNumber('');
    };

    // --- 5. Keybinding Logic (Gaming Layout) ---
    const [keyBuffer, setKeyBuffer] = useState('');
    const keyTimeoutRef = useRef<any>(null);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Ignore if typing in an input
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

            // Handle SPACE for Scroll Prevention if mapped to action
            if (e.code === 'Space' || e.key === ' ') {
                e.preventDefault();
            }

            const key = e.key.toUpperCase();

            // 1. CANCEL / ESCAPE
            if (key === 'ESCAPE') {
                setSelectedPlayer(null);
                setPendingAction(null);
                setKeyBuffer('');
                setIsShooting(false);
                return;
            }

            // 2. NUMBER INPUT (0-9)
            if (/^[0-9]$/.test(key)) {
                if (keyTimeoutRef.current) clearTimeout(keyTimeoutRef.current);

                const newBuffer = keyBuffer + key;
                setKeyBuffer(newBuffer);

                keyTimeoutRef.current = setTimeout(() => {
                    const numberToFind = parseInt(newBuffer);

                    // Logic: Find player with this number
                    // Priority: 
                    // 1. If we have a pending action that needs a teammate (Pass), prioritize ONLY teammates
                    // 2. Otherwise try to find player in current selection context or just cycle

                    // Filter Context
                    if ((pendingAction?.type === 'Pass' || pendingAction?.type === 'Through Ball') && pendingAction.sourcePlayer) {
                        const teamPlayers = players.filter(p => p.team === pendingAction.sourcePlayer?.team);
                        const found = teamPlayers.find(p => p.number === numberToFind);
                        if (found) {
                            handlePlayerClick(found);
                            setKeyBuffer('');
                            return;
                        }
                    }

                    // General Selection
                    const matches = players.filter(p => p.number === numberToFind);

                    if (matches.length === 1) {
                        handlePlayerClick(matches[0]);
                    } else if (matches.length > 1) {
                        // Cycle if duplicated numbers
                        const currentIdx = matches.findIndex(p => p.player_id === selectedPlayer?.player_id);
                        const nextMatch = matches[(currentIdx + 1) % matches.length];
                        handlePlayerClick(nextMatch);
                    }

                    setKeyBuffer('');
                }, 400);

                return;
            }

            // 3. GAMING ACTION SHORTCUTS (WASD + Space)
            if (!pendingAction && !isShooting) {
                switch (key) {
                    case ' ':             // SPACE -> SHOOT
                        setIsShooting(true);
                        break;
                    case 'W': initiateAction('Through Ball'); break; // Forward Action
                    case 'S': initiateAction('Pass'); break;         // Back/Safe Action
                    case 'A': initiateAction('Cross'); break;
                    case 'D': initiateAction('Dribble'); break;
                    case 'Q': initiateAction('Tackle'); break;
                    case 'E': initiateAction('Block'); break;
                    case 'C': initiateAction('Clearance'); break;
                    case 'P': initiateAction('Pass'); break;         // Keep P as legacy/logical fallback
                }
            } else if (isShooting) {
                // Shoot Mode Shortcuts (Mapped to directional feel or standard gaming keys)
                switch (key) {
                    case ' ': // Confirm Goal (Space)
                    case 'ENTER':
                        commitEvent('Goal', selectedPlayer); setIsShooting(false);
                        break;
                    case 'W': // Up/Aim High -> On Target
                    case 'O':
                        commitEvent('Shot On Target', selectedPlayer); setIsShooting(false);
                        break;
                    case 'S': // Down/Low/Wide -> Off Target
                    case 'M':
                        commitEvent('Shot Off Target', selectedPlayer); setIsShooting(false);
                        break;
                    case 'A': // Side -> Blocked
                    case 'B':
                        commitEvent('Shot Blocked', selectedPlayer); setIsShooting(false);
                        break;
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [players, selectedPlayer, pendingAction, isShooting, keyBuffer]);

    // --- Mock Simulation (Client-Side) ---
    const simulateEvents = async (minutes: number) => {
        if (!matchId || players.length === 0) return;

        const batch = writeBatch(db);
        let eventCount = 0;

        // Using 15 mock events for quick test
        for (let i = 0; i < 15; i++) {
            const player = players[Math.floor(Math.random() * players.length)];
            const time = Math.floor(Math.random() * minutes * 60); // Random second

            const eventRef = doc(collection(db, 'events')); // New doc ref with auto ID
            batch.set(eventRef, {
                match_id: matchId,
                player_id: player.player_id, // Now guaranteed to be string
                team: player.team,
                action_type: Math.random() > 0.8 ? 'Goal' : (Math.random() > 0.5 ? 'Shot On Target' : 'Pass'),
                minute: Math.floor(time / 60),
                second: time % 60,
                timestamp: new Date()
            });
            eventCount++;
        }

        try {
            await batch.commit();
            alert(`Simulated ${eventCount} events!`);
        } catch (e) { console.error(e); }
    };

    // --- Render ---

    // --- Responsive / Mobile Logic ---
    const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
    const [mobileTab, setMobileTab] = useState<'MATCH' | 'TEAM_A' | 'TEAM_B'>('MATCH');

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth < 768);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // --- Render ---

    const POSITIONS = ['ST', 'CF', 'RW', 'LW', 'CAM', 'RM', 'LM', 'CM', 'CDM', 'LWB', 'RWB', 'LB', 'RB', 'CB', 'GK'];
    const getPositionRank = (pos: string) => {
        const index = POSITIONS.indexOf(pos);
        return index === -1 ? 99 : index;
    };

    const renderTeamColumn = (teamSide: 'A' | 'B') => {
        const teamName = teamSide === 'A' ? match?.team_a : match?.team_b;
        const teamPlayers = players.filter(p => p.team === teamSide); // Populate from DB

        // Sort Players by Position
        const displayPlayers = teamPlayers.length > 0 ? teamPlayers.sort((a, b) => getPositionRank(a.position || '') - getPositionRank(b.position || '')) : Array.from({ length: 11 }).map((_, i) => ({
            player_id: `mock-${teamSide}-${i}`,
            name: `${teamSide === 'A' ? 'A' : 'B'}-Player ${i + 1}`,
            number: i + 1,
            team: teamSide,
            position: 'CM',
            cards: []
        }) as Player);

        return (
            <div className={`team - col ${!isMobile ? 'glass-panel' : ''} `} style={{
                display: 'flex',
                flexDirection: 'column',
                height: '100%',
                margin: !isMobile ? '10px' : '0',
                overflow: 'hidden',
                paddingBottom: isMobile ? '60px' : '0'
            }}>
                <div style={{ padding: '15px', background: 'rgba(0,0,0,0.2)', textAlign: 'center', fontWeight: 'bold', borderBottom: '1px solid rgba(255,255,255,0.05)', letterSpacing: '1px' }}>
                    {teamName || `Team ${teamSide} `}
                </div>
                <div style={{ padding: '10px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <button className="btn" style={{ fontSize: '0.8em', padding: '8px' }} onClick={() => initiateAction('Substitution')}>Subs 🔄</button>
                    <button className="btn" style={{ fontSize: '0.8em', padding: '8px', border: '1px solid #FCD34D' }} onClick={() => initiateAction('Card')}>Card 🟨🟥</button>
                    <button className="btn" style={{ fontSize: '0.8em', padding: '8px' }} onClick={() => { setPendingAction({ type: 'Set Piece', team: teamSide, stage: 'SELECT_TYPE' }); setSelectedPlayer(null); }}>Set Piece 🎯</button>
                    <button className="btn" style={{ fontSize: '0.8em', padding: '8px' }} onClick={() => initiateAction('Corner')}>Corner 🚩</button>
                </div>
                <div style={{ flex: 1, overflowY: 'auto', padding: '10px' }}>
                    {displayPlayers.map(p => (
                        <div key={p.player_id}
                            onClick={() => {
                                handlePlayerClick(p as Player);
                            }}
                            style={{
                                padding: '12px', marginBottom: '8px',
                                background: selectedPlayer?.player_id === p.player_id ? 'linear-gradient(90deg, #FCD34D 0%, #F59E0B 100%)' : 'rgba(255,255,255,0.05)',
                                color: selectedPlayer?.player_id === p.player_id ? 'black' : 'rgba(255,255,255,0.8)',
                                cursor: 'pointer', display: 'flex', justifyContent: 'space-between', borderRadius: '8px',
                                border: selectedPlayer?.player_id === p.player_id ? 'none' : '1px solid rgba(255,255,255,0.05)',
                                fontWeight: selectedPlayer?.player_id === p.player_id ? 'bold' : 'normal',
                                transform: selectedPlayer?.player_id === p.player_id ? 'scale(1.02)' : 'none',
                                transition: 'all 0.2s'
                            }}>
                            <span style={{ opacity: 0.7, width: '30px' }}>#{p.number}</span>
                            <div style={{ flex: 1, display: 'flex', alignItems: 'center' }}>
                                <span style={{ fontSize: '0.8em', color: '#FCD34D', marginRight: '6px', fontWeight: 'bold' }}>{p.position}</span>
                                <span style={{
                                    textDecoration: p.cards?.includes('Red') ? 'line-through' : 'none',
                                    color: p.cards?.includes('Red') ? '#EF4444' : 'inherit'
                                }}>{p.name}</span>
                                {p.cards?.includes('Yellow') && !p.cards?.includes('Red') && <span style={{ marginLeft: '5px', fontSize: '0.8em' }}>🟨</span>}
                                {p.cards?.includes('Red') && <span style={{ marginLeft: '5px', fontSize: '0.8em' }}>🟥</span>}
                            </div>
                        </div>
                    ))}
                </div>
            </div>

        );
    };

    const renderCenterColumn = () => (
        <div className="center-col" style={{ display: 'flex', flexDirection: 'column', height: '100%', paddingBottom: isMobile ? '60px' : '0' }}>
            {/* TIMER & STATUS Header */}
            <div style={{ padding: '20px', textAlign: 'center' }}>
                <div style={{ fontSize: '3em', fontWeight: 'bold', fontFamily: 'monospace', color: isRunning ? '#fff' : '#94A3B8', textShadow: isRunning ? '0 0 20px rgba(59, 130, 246, 0.5)' : 'none' }}>
                    {formatTime(timer)}
                </div>
                {pendingAction && <div style={{ color: '#FCD34D', marginTop: '5px', fontWeight: 'bold', animation: 'pulse 1s infinite' }}>ACTION PENDING: FINISH BELOW</div>}
                <div style={{ fontSize: '0.9em', color: '#94A3B8', marginBottom: '15px', letterSpacing: '2px', textTransform: 'uppercase' }}>
                    {matchPhase.replace('_', ' ')}
                </div>

                {/* PHASE CONTROLS */}

                {/* 1. Normal Play Controls */}
                {(matchPhase === 'FIRST_HALF' || matchPhase === 'SECOND_HALF') && (
                    <div style={{ display: 'flex', justifyContent: 'center', gap: '15px' }}>
                        <button className="btn"
                            style={{
                                width: '120px',
                                background: isRunning ? 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)' : 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                                borderRadius: '30px'
                            }}
                            onClick={() => setIsRunning(!isRunning)}>
                            {isRunning ? 'PAUSE' : 'RESUME'}
                        </button>

                        {/* Show "Add Stoppage" button if near end (45 or 90) and paused */}
                        {!isRunning && !isStoppageAdded && ((timer >= 45 * 60 && matchPhase === 'FIRST_HALF') || (timer >= 90 * 60 && matchPhase === 'SECOND_HALF')) && (
                            <button className="btn" style={{ background: '#EAB308', color: 'black', borderRadius: '30px' }} onClick={handleStoppageInput}>
                                + Add Time
                            </button>
                        )}
                    </div>
                )}

                {/* 2. Half Time Controls */}
                {matchPhase === 'HT' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <button className="btn" style={{ background: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)', color: 'black', width: '100%' }}
                            onClick={() => navigate(`/match/${matchId}/analysis`, { state: { type: 'HT' } })}>
                            View Half - Time Report 📊
                        </button >
                        <button className="btn" style={{ background: 'rgba(255,255,255,0.1)', width: '100%' }} onClick={startSecondHalf}>
                            Start Second Half ▶
                        </button>
                    </div >
                )}

                {/* 3. Full Time Controls */}
                {
                    matchPhase === 'FT' && (
                        <div>
                            <button className="btn" style={{ background: 'linear-gradient(135deg, #3B82F6 0%, #2563EB 100%)', width: '100%' }}
                                onClick={() => navigate(`/match/${matchId}/analysis`, { state: { type: 'FT' } })}>
                                View Full Match Report 🏆
                            </button>
                        </div>
                    )
                }

                {/* TEST MODE CONTROLS */}
                <div style={{ marginTop: '15px', padding: '10px', background: '#334155', borderRadius: '8px', fontSize: '0.8em', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <div style={{ fontWeight: 'bold', color: '#94A3B8' }}>DEV CONTROLS</div>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: '5px' }}>
                        <button className="btn-small" onClick={() => setTimer(prev => prev + 900)}>+15m</button>

                        <button className="btn-small" style={{ background: '#F59E0B', color: 'black' }} onClick={async () => {
                            if (confirm("Jump to Half-Time & Simulate Data?")) {
                                await simulateEvents(45);
                                setTimer(45 * 60);
                                setMatchPhase('HT');
                                setStoppageTime(0);
                                setIsStoppageAdded(false);
                                setIsRunning(false);
                            }
                        }}>
                            Jump HT (45')
                        </button>

                        <button className="btn-small" style={{ background: '#3B82F6' }} onClick={async () => {
                            if (confirm("Jump to Full-Time & Simulate Data?")) {
                                await simulateEvents(30);
                                setTimer(90 * 60);
                                setMatchPhase('FT');
                                setIsRunning(false);
                            }
                        }}>
                            Jump FT (90')
                        </button>
                    </div>
                </div>

            </div >

            {/* ACTION AREA (Only enabled if running) */}
            < div id="actions-section" className={!isMobile ? "glass-panel" : ""} style={{
                flex: 1, margin: !isMobile ? '10px' : '0', padding: '20px',
                display: 'flex', flexDirection: 'column', gap: '20px',
                opacity: isRunning || isShooting ? 1 : 0.5,
                pointerEvents: isRunning || isShooting ? 'auto' : 'none',
                overflowY: 'auto',
                border: !isMobile ? 'var(--glass-border)' : 'none',
                background: !isMobile ? 'var(--glass-bg)' : 'transparent'
            }}>
                <div style={{ textAlign: 'center', opacity: 0.7, textTransform: 'uppercase', letterSpacing: '2px', fontSize: '0.8em', color: '#94A3B8' }}>
                    {selectedPlayer ? <span style={{ color: '#FCD34D', fontWeight: 'bold' }}>{selectedPlayer.name}</span> : 'Select a Player to log action'}
                </div>

                {/* Dynamic Action Status / Prompt */}
                {
                    pendingAction && (
                        <div style={{ background: '#F59E0B', color: 'black', padding: '10px', borderRadius: '8px', marginBottom: '10px', fontWeight: 'bold', textAlign: 'center' }}>
                            {pendingAction.type === 'Pass' || pendingAction.type === 'Through Ball' ? `Select Receiver for ${pendingAction.sourcePlayer?.name}'s ${pendingAction.type}` : ''}
                            {pendingAction.type === 'Corner' ? 'Select Corner Taker' : ''}
                            {pendingAction.type === 'Card' ? (
                                <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
                                    <span>Card for {pendingAction.sourcePlayer?.name}:</span>
                                    <button onClick={() => handleCardSelection('Yellow')} style={{ background: '#FCD34D', border: 'none', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>Yellow</button>
                                    <button onClick={() => handleCardSelection('Red')} style={{ background: '#EF4444', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>Red</button>
                                    <button onClick={() => setPendingAction(null)} style={{ background: 'transparent', border: '1px solid black', padding: '5px', borderRadius: '4px', cursor: 'pointer' }}>Cancel</button>
                                </div>
                            ) : ''}
                            {pendingAction.type === 'Set Piece' && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>

                                    {/* 1. SELECT TYPE */}
                                    {pendingAction.stage === 'SELECT_TYPE' && (
                                        <>
                                            <div>Select Set Piece Type for Team {pendingAction.team}</div>
                                            <div style={{ display: 'flex', gap: '5px' }}>
                                                {['Penalty', 'Free Kick', 'Throw-in'].map(t => (
                                                    <button key={t} className="btn-small" onClick={() => setPendingAction({ ...pendingAction, subType: t, stage: 'SELECT_PLAYER' })}>
                                                        {t}
                                                    </button>
                                                ))}
                                                <button className="btn-small" style={{ background: 'transparent', border: '1px solid #666' }} onClick={() => setPendingAction(null)}>Cancel</button>
                                            </div>
                                        </>
                                    )}

                                    {/* 2. SELECT PLAYER */}
                                    {pendingAction.stage === 'SELECT_PLAYER' && (
                                        <div>
                                            Select <b>{pendingAction.subType} Taker</b> from Team {pendingAction.team} list...
                                            <button className="btn-small" style={{ marginLeft: '10px', background: 'transparent', border: '1px solid #666' }} onClick={() => setPendingAction(null)}>Cancel</button>
                                        </div>
                                    )}

                                    {/* 3. SELECT OUTCOME */}
                                    {pendingAction.stage === 'SELECT_OUTCOME' && (
                                        <>
                                            <div>
                                                <b>{pendingAction.subType}</b> by {pendingAction.sourcePlayer?.name}
                                            </div>
                                            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', justifyContent: 'center' }}>
                                                {/* PENALTY OUTCOMES */}
                                                {pendingAction.subType === 'Penalty' && (
                                                    <>
                                                        <button className="btn-small" style={{ background: '#10B981' }}
                                                            onClick={() => { commitEvent('Penalty', pendingAction.sourcePlayer!, { outcome: 'Goal' }); setPendingAction(null); }}>Goal ⚽</button>
                                                        <button className="btn-small" style={{ background: '#EF4444' }}
                                                            onClick={() => { commitEvent('Penalty', pendingAction.sourcePlayer!, { outcome: 'Missed' }); setPendingAction(null); }}>Missed ❌</button>
                                                    </>
                                                )}

                                                {/* FREE KICK OUTCOMES */}
                                                {pendingAction.subType === 'Free Kick' && (
                                                    <>
                                                        <button className="btn-small" style={{ background: '#F59E0B' }}
                                                            onClick={() => { commitEvent('Free Kick', pendingAction.sourcePlayer!, { outcome: 'On Goal' }); setPendingAction(null); }}>On Goal</button>
                                                        <button className="btn-small" style={{ background: '#64748B' }}
                                                            onClick={() => { commitEvent('Free Kick', pendingAction.sourcePlayer!, { outcome: 'Off Goal' }); setPendingAction(null); }}>Off Goal</button>
                                                        <button className="btn-small" style={{ background: '#3B82F6' }}
                                                            onClick={() => { commitEvent('Free Kick', pendingAction.sourcePlayer!, { outcome: 'Pass' }); setPendingAction(null); }}>Pass to Team</button>
                                                    </>
                                                )}

                                                {/* THROW-IN OUTCOMES (Location) */}
                                                {pendingAction.subType === 'Throw-in' && (
                                                    <>
                                                        <span style={{ width: '100%', fontSize: '0.8em', marginBottom: '5px' }}>From where?</span>
                                                        <button className="btn-small"
                                                            onClick={() => { commitEvent('Throw-in', pendingAction.sourcePlayer!, { location: 'Defensive Third' }); setPendingAction(null); }}>Back</button>
                                                        <button className="btn-small"
                                                            onClick={() => { commitEvent('Throw-in', pendingAction.sourcePlayer!, { location: 'Middle Third' }); setPendingAction(null); }}>Mid</button>
                                                        <button className="btn-small"
                                                            onClick={() => { commitEvent('Throw-in', pendingAction.sourcePlayer!, { location: 'Attacking Third' }); setPendingAction(null); }}>Opponent's Half</button>
                                                    </>
                                                )}

                                                <button className="btn-small" style={{ background: 'transparent', border: '1px solid #666' }} onClick={() => setPendingAction(null)}>Cancel</button>
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    )
                }

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
                    <button className="btn-action" onClick={() => initiateAction('Pass')}>Pass</button>
                    <button className="btn-action" onClick={() => initiateAction('Through Ball')}>Through Ball</button>
                    <button className="btn-action" onClick={() => initiateAction('Dribble')}>Dribble</button>
                    <button className="btn-action" onClick={() => initiateAction('Cross')}>Cross</button>
                    <button className="btn-action" onClick={() => initiateAction('Tackle')}>Tackle</button>
                    <button className="btn-action" onClick={() => initiateAction('Block')}>Block</button>
                    <button className="btn-action" onClick={() => initiateAction('Clearance')}>Clearance</button>
                </div>

                <div style={{ marginTop: 'auto', background: 'rgba(0,0,0,0.2)', padding: '15px', borderRadius: '16px', border: '1px solid rgba(255,255,255,0.05)' }}>
                    {!isShooting ? (
                        <button className="btn" style={{ width: '100%', height: '60px', fontSize: '1.5em', background: 'linear-gradient(135deg, #FCD34D 0%, #F59E0B 100%)', color: 'black', boxShadow: '0 0 20px rgba(245, 158, 11, 0.2)' }}
                            onClick={() => setIsShooting(true)} disabled={!selectedPlayer}>
                            SHOOT 🎯
                        </button>
                    ) : (
                        <div style={{ animation: 'fadeIn 0.2s' }}>
                            <div style={{ textAlign: 'center', marginBottom: '15px', fontWeight: 'bold', letterSpacing: '1px' }}>SHOT RESULT</div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                <button className="btn" style={{ background: '#10B981', color: 'black' }} onClick={() => { commitEvent('Goal', selectedPlayer); setIsShooting(false); }}>GOAL ⚽</button>
                                <button className="btn" style={{ background: '#F59E0B', color: 'black' }} onClick={() => { commitEvent('Shot On Target', selectedPlayer); setIsShooting(false); }}>ON TARGET</button>
                                <button className="btn" style={{ background: 'rgba(255,255,255,0.1)' }} onClick={() => { commitEvent('Shot Off Target', selectedPlayer); setIsShooting(false); }}>OFF TARGET</button>
                                <button className="btn" style={{ background: 'rgba(255,255,255,0.1)' }} onClick={() => { commitEvent('Shot Blocked', selectedPlayer); setIsShooting(false); }}>BLOCKED</button>
                            </div>
                            <button style={{ width: '100%', marginTop: '15px', padding: '10px', background: 'transparent', border: '1px solid #666', color: '#999', borderRadius: '8px' }}
                                onClick={() => setIsShooting(false)}>Cancel</button>
                        </div>
                    )}
                </div>
            </div >
        </div >
    );

    return (
        <div className="live-match-container" style={{
            display: isMobile ? 'block' : 'grid',
            gridTemplateColumns: isMobile ? '1fr' : '25% 50% 25%',
            height: '100vh',
            background: 'var(--bg-primary)',
            color: 'white',
            overflow: 'hidden',
            backgroundImage: 'radial-gradient(circle at 50% 0%, #1e293b 0%, #020617 100%)'
        }}>
            {/* DESKTOP VIEW */}
            {!isMobile && (
                <>
                    {renderTeamColumn('A')}
                    {renderCenterColumn()}
                    {renderTeamColumn('B')}
                </>
            )}

            {/* MOBILE VIEW */}
            {isMobile && (
                <>
                    <div style={{ height: 'calc(100vh - 70px)', overflow: 'hidden' }}>
                        {mobileTab === 'MATCH' && renderCenterColumn()}
                        {mobileTab === 'TEAM_A' && renderTeamColumn('A')}
                        {mobileTab === 'TEAM_B' && renderTeamColumn('B')}
                    </div>

                    {/* Bottom Nav */}
                    <div className="glass-panel" style={{
                        position: 'fixed', bottom: 10, left: 10, right: 10, height: '60px',
                        display: 'flex', justifyContent: 'space-around', alignItems: 'center', zIndex: 100,
                        borderRadius: '20px', border: '1px solid rgba(255,255,255,0.1)'
                    }}>
                        <button
                            onClick={() => setMobileTab('TEAM_A')}
                            style={{ background: 'transparent', border: 'none', color: mobileTab === 'TEAM_A' ? '#60A5FA' : '#94A3B8', fontWeight: 'bold' }}
                        >
                            🛡️ {match?.team_a?.substring(0, 3) || 'Home'}
                        </button>
                        <button
                            onClick={() => setMobileTab('MATCH')}
                            style={{ background: 'transparent', border: 'none', color: mobileTab === 'MATCH' ? '#FCD34D' : '#94A3B8', fontWeight: 'bold', fontSize: '1.2em' }}
                        >
                            ⚽
                        </button>
                        <button
                            onClick={() => setMobileTab('TEAM_B')}
                            style={{ background: 'transparent', border: 'none', color: mobileTab === 'TEAM_B' ? '#F472B6' : '#94A3B8', fontWeight: 'bold' }}
                        >
                            ⚔️ {match?.team_b?.substring(0, 3) || 'Away'}
                        </button>
                    </div>
                </>
            )}
            {/* Sub Modal */}
            {showSubModal && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
                    <div className="glass-panel" style={{ padding: '20px', width: '90%', maxWidth: '400px', borderRadius: '12px', background: '#0F172A' }}>
                        <h3 style={{ marginBottom: '15px' }}>Substitution 🔄</h3>

                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ display: 'block', marginBottom: '5px', color: '#94A3B8' }}>Player OUT (Select active player)</label>
                            <select
                                style={{ width: '100%', padding: '10px', background: '#1E293B', color: 'white', border: '1px solid #334155', borderRadius: '6px' }}
                                onChange={(e) => {
                                    const p = players.find(pl => pl.player_id === e.target.value);
                                    setSubOutPlayer(p || null);
                                }}
                                value={subOutPlayer?.player_id || ''}
                            >
                                <option value="">Select Player...</option>
                                {players.map(p => (
                                    <option key={p.player_id} value={p.player_id}>{p.team} - {p.name}</option>
                                ))}
                            </select>
                        </div>

                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ display: 'block', marginBottom: '5px', color: '#94A3B8' }}>Player IN</label>
                            <div style={{ display: 'flex', gap: '5px' }}>
                                <input
                                    placeholder="#"
                                    style={{ width: '50px', padding: '10px', background: '#1E293B', color: 'white', border: '1px solid #334155', borderRadius: '6px' }}
                                    value={newPlayerNumber}
                                    onChange={e => setNewPlayerNumber(e.target.value)}
                                />
                                <input
                                    placeholder="Name"
                                    style={{ flex: 1, padding: '10px', background: '#1E293B', color: 'white', border: '1px solid #334155', borderRadius: '6px' }}
                                    value={newPlayerName}
                                    onChange={e => setNewPlayerName(e.target.value)}
                                />
                            </div>
                        </div>

                        <div style={{ display: 'flex', gap: '10px' }}>
                            <button className="btn" style={{ flex: 1, background: '#334155' }} onClick={() => setShowSubModal(false)}>Cancel</button>
                            <button className="btn btn-primary" style={{ flex: 1 }} onClick={performSubstitution}>Confirm Sub</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default LiveMatch;
