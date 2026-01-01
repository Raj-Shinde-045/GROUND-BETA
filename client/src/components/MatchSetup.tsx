import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../lib/firebase';
import { collection, doc, writeBatch } from 'firebase/firestore';

interface Player {
    name: string;
    number: number;
    position: string;
}

const POSITIONS = ['ST', 'CF', 'RW', 'LW', 'CAM', 'RM', 'LM', 'CM', 'CDM', 'LWB', 'RWB', 'LB', 'RB', 'CB', 'GK'];

const getPositionRank = (pos: string) => {
    const index = POSITIONS.indexOf(pos);
    return index === -1 ? 99 : index;
};

const MatchSetup = () => {
    const navigate = useNavigate();
    const [teamA, setTeamA] = useState('Real Madrid');
    const [teamB, setTeamB] = useState('Barcelona');
    const [playersA, setPlayersA] = useState<Player[]>([
        { name: 'Vinicius Jr', number: 7, position: 'LW' },
        { name: 'Modric', number: 10, position: 'CM' },
        { name: 'Courtois', number: 1, position: 'GK' }
    ]);
    const [playersB, setPlayersB] = useState<Player[]>([
        { name: 'Lewandowski', number: 9, position: 'ST' },
        { name: 'Pedri', number: 8, position: 'CM' },
        { name: 'Ter Stegen', number: 1, position: 'GK' }
    ]);
    const [newPlayerName, setNewPlayerName] = useState('');
    const [newPlayerNumber, setNewPlayerNumber] = useState('');
    const [newPlayerPosition, setNewPlayerPosition] = useState('CM');
    const [activeTab, setActiveTab] = useState<'A' | 'B'>('A');

    const sortPlayers = (players: Player[]) => {
        return [...players].sort((a, b) => getPositionRank(a.position) - getPositionRank(b.position));
    };

    const addPlayer = () => {
        if (!newPlayerName || !newPlayerNumber) return;
        const player: Player = {
            name: newPlayerName,
            number: parseInt(newPlayerNumber),
            position: newPlayerPosition
        };
        if (activeTab === 'A') {
            setPlayersA(sortPlayers([...playersA, player]));
        } else {
            setPlayersB(sortPlayers([...playersB, player]));
        }
        setNewPlayerName('');
        setNewPlayerNumber('');
        setNewPlayerPosition('CM'); // Reset to default
    };

    const quickStart = () => {
        const teamAName = 'Real Madrid';
        const teamBName = 'Barcelona';

        const realMadrid = sortPlayers([
            { name: 'Courtois', number: 1, position: 'GK' },
            { name: 'Carvajal', number: 2, position: 'RB' },
            { name: 'Militao', number: 3, position: 'CB' },
            { name: 'Alaba', number: 4, position: 'CB' },
            { name: 'Mendy', number: 23, position: 'LB' },
            { name: 'Tchouameni', number: 18, position: 'CDM' },
            { name: 'Kroos', number: 8, position: 'CM' },
            { name: 'Valverde', number: 15, position: 'CM' },
            { name: 'Bellingham', number: 5, position: 'CAM' },
            { name: 'Vinicius Jr', number: 7, position: 'LW' },
            { name: 'Rodrygo', number: 11, position: 'RW' }
        ]);

        const barcelona = sortPlayers([
            { name: 'Ter Stegen', number: 1, position: 'GK' },
            { name: 'Cancelo', number: 2, position: 'RB' },
            { name: 'Araujo', number: 4, position: 'CB' },
            { name: 'Christensen', number: 15, position: 'CB' },
            { name: 'Balde', number: 3, position: 'LB' },
            { name: 'Romeu', number: 18, position: 'CDM' },
            { name: 'De Jong', number: 21, position: 'CM' },
            { name: 'Gundogan', number: 22, position: 'CM' },
            { name: 'Pedri', number: 8, position: 'CM' },
            { name: 'Gavi', number: 6, position: 'CM' },
            { name: 'Lewandowski', number: 9, position: 'ST' }
        ]);

        setTeamA(teamAName);
        setTeamB(teamBName);
        setPlayersA(realMadrid);
        setPlayersB(barcelona);

        // Immediate start with these values
        startMatch(teamAName, teamBName, realMadrid, barcelona);
    };

    const startMatch = async (
        tA = teamA,
        tB = teamB,
        pA = playersA,
        pB = playersB
    ) => {
        if (!tA || !tB) {
            alert('Please enter team names');
            return;
        }

        try {
            const batch = writeBatch(db);

            // 1. Create Match Doc
            const matchRef = doc(collection(db, 'matches'));
            batch.set(matchRef, {
                team_a: tA,
                team_b: tB,
                status: 'LIVE',
                created_at: new Date()
            });

            // 2. Add Players for Team A
            pA.forEach(p => {
                const pRef = doc(collection(db, 'players'));
                batch.set(pRef, {
                    match_id: matchRef.id,
                    name: p.name,
                    number: p.number,
                    position: p.position || 'CM', // Default if missing
                    team: 'A'
                });
            });

            // 3. Add Players for Team B
            pB.forEach(p => {
                const pRef = doc(collection(db, 'players'));
                batch.set(pRef, {
                    match_id: matchRef.id,
                    name: p.name,
                    number: p.number,
                    position: p.position || 'CM', // Default if missing
                    team: 'B'
                });
            });

            await batch.commit();
            console.log('Match created with ID:', matchRef.id);

            // Navigate to Match Control
            navigate('/match/' + matchRef.id);
        } catch (error) {
            console.error('Error creating match:', error);
            alert('Failed to create match');
        }
    };

    const removePlayer = (index: number) => {
        if (activeTab === 'A') {
            const newPlayers = [...playersA];
            newPlayers.splice(index, 1);
            setPlayersA(newPlayers);
        } else {
            const newPlayers = [...playersB];
            newPlayers.splice(index, 1);
            setPlayersB(newPlayers);
        }
    };

    return (
        <div style={{ padding: '20px' }}>
            <h1>New Match</h1>

            <div className="card">
                <div style={{ marginBottom: '10px' }}>
                    <label>Team A Name</label>
                    <input
                        type="text"
                        value={teamA}
                        onChange={(e) => setTeamA(e.target.value)}
                        style={{ width: '100%', padding: '8px', marginTop: '5px' }}
                    />
                </div>
                <div>
                    <label>Team B Name</label>
                    <input
                        type="text"
                        value={teamB}
                        onChange={(e) => setTeamB(e.target.value)}
                        style={{ width: '100%', padding: '8px', marginTop: '5px' }}
                    />
                </div>
            </div>

            <div className="card">
                <h3>Squad Selection ({activeTab === 'A' ? teamA || 'Team A' : teamB || 'Team B'})</h3>
                <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
                    <button
                        className={`btn ${activeTab === 'A' ? 'btn-primary' : ''}`}
                        onClick={() => setActiveTab('A')}
                        style={{ flex: 1 }}
                    >
                        Team A
                    </button>
                    <button
                        className={`btn ${activeTab === 'B' ? 'btn-primary' : ''}`}
                        onClick={() => setActiveTab('B')}
                        style={{ flex: 1 }}
                    >
                        Team B
                    </button>
                </div>

                <div style={{ display: 'flex', gap: '5px', marginBottom: '10px', flexWrap: 'wrap' }}>
                    <input
                        type="number"
                        placeholder="#"
                        value={newPlayerNumber}
                        onChange={(e) => setNewPlayerNumber(e.target.value)}
                        style={{ width: '50px', padding: '8px' }}
                    />
                    <select
                        value={newPlayerPosition}
                        onChange={(e) => setNewPlayerPosition(e.target.value)}
                        style={{ padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }}
                    >
                        {POSITIONS.map(pos => <option key={pos} value={pos}>{pos}</option>)}
                    </select>
                    <input
                        type="text"
                        placeholder="Player Name"
                        value={newPlayerName}
                        onChange={(e) => setNewPlayerName(e.target.value)}
                        style={{ flex: 1, padding: '8px' }}
                    />
                    <button className="btn btn-primary" onClick={addPlayer}>+</button>
                </div>

                <ul style={{ listStyle: 'none', padding: 0 }}>
                    {(activeTab === 'A' ? playersA : playersB).map((p, i) => (
                        <li key={i} style={{ padding: '8px', borderBottom: '1px solid #334155', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span><strong>#{p.number}</strong> <span style={{ color: '#FCD34D', fontSize: '0.8em', marginRight: '5px' }}>({p.position || '?'})</span> {p.name}</span>
                            <button
                                onClick={() => removePlayer(i)}
                                style={{
                                    background: '#EF4444',
                                    color: 'white',
                                    border: 'none',
                                    borderRadius: '4px',
                                    width: '24px',
                                    height: '24px',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '0.8em'
                                }}
                            >
                                ✕
                            </button>
                        </li>
                    ))}
                </ul>
            </div>

            <button
                className="btn btn-primary"
                style={{ width: '100%', marginTop: '20px', padding: '16px', fontSize: '1.2em' }}
                onClick={() => startMatch()}
            >
                START MATCH
            </button>

            <button
                className="btn"
                style={{ width: '100%', marginTop: '10px', padding: '16px', fontSize: '1.2em', background: '#334155' }}
                onClick={quickStart}
            >
                QUICK START (11v11)
            </button>
        </div>
    );
};

export default MatchSetup;
