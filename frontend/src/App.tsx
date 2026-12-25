import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Home from './pages/Home';
import Protocol from './pages/Protocol';
import Timer from './pages/Timer';
import IshPalette from './pages/IshPalette';
import RnaScope from './pages/RnaScope';
import IhcDab from './pages/IhcDab';
import IhcFluoro from './pages/IhcFluoro';
import CellThaw from './pages/CellThaw';
import CellFreeze from './pages/CellFreeze';
import TissueDigest from './pages/TissueDigest';
import ChondroPellet from './pages/ChondroPellet';
import FlowCytometry from './pages/FlowCytometry';
import DailyPlan from './pages/DailyPlan';
import LogsViewer from './pages/LogsViewer';
import { useScreenWakeLock } from './useScreenWakeLock';

// index.html が URL のディレクトリ (/<app>/) から設定するアプリ名
const APP_START_ROUTES: Record<string, string> = {
  msc: '/protocol',
  digest: '/tissue-digest',
  thaw: '/cell-thaw',
  freeze: '/cell-freeze',
  pellet: '/chondro-pellet',
  facs: '/facs',
  plan: '/daily-plan',
  ihc: '/timer',
  dab: '/ihc-dab',
  fluoro: '/ihc-fluoro',
  ish: '/ish-palette',
  rnascope: '/rnascope',
};

function App() {
  const appName = (window as { __APP_NAME__?: string }).__APP_NAME__ ?? 'home';
  const startRoute = APP_START_ROUTES[appName];

  // 実験中に画面が消えないよう、どのアプリでも表示中はスリープを抑制する
  useScreenWakeLock();

  return (
    <Router>
      <Routes>
        <Route path="/" element={startRoute ? <Navigate to={startRoute} replace /> : <Home />} />
        <Route path="/protocol" element={<Protocol />} />
        <Route path="/tissue-digest" element={<TissueDigest />} />
        <Route path="/cell-thaw" element={<CellThaw />} />
        <Route path="/cell-freeze" element={<CellFreeze />} />
        <Route path="/chondro-pellet" element={<ChondroPellet />} />
        <Route path="/facs" element={<FlowCytometry />} />
        <Route path="/daily-plan" element={<DailyPlan />} />
        <Route path="/timer" element={<Timer />} />
        <Route path="/ihc-dab" element={<IhcDab />} />
        <Route path="/ihc-fluoro" element={<IhcFluoro />} />
        <Route path="/ish-palette" element={<IshPalette />} />
        <Route path="/rnascope" element={<RnaScope />} />
        <Route path="/logs" element={<LogsViewer />} />
      </Routes>
    </Router>
  );
}

export default App;
