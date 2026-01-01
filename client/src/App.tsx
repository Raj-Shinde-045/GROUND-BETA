import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import MatchSetup from './components/MatchSetup';
import LiveMatch from './components/LiveMatch';
import AnalysisPage from './components/AnalysisPage';
import './App.css';

function App() {
    return (
        <Router>
            <div className="app-container">
                <Routes>
                    <Route path="/" element={<MatchSetup />} />
                    <Route path="/match/:matchId" element={<LiveMatch />} />
                    <Route path="/match/:matchId/analysis" element={<AnalysisPage />} />
                </Routes>
            </div>
        </Router>
    );
}

export default App;
