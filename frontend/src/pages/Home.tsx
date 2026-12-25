
import './Home.css';

export default function Home() {
  const base = import.meta.env.BASE_URL;
  return (
    <div className="container">
      <h1>📱 Apps</h1>
      <div className="app-grid">
        <a href={`${base}plan/`} className="app-card">
          <div className="app-icon" style={{ color: '#00695c' }}>📅</div>
          <div className="app-title">本日の実験計画</div>
          <div className="app-desc">PC連携・複数手法オーダーメイド</div>
        </a>
        <a href={`${base}facs/`} className="app-card">
          <div className="app-icon" style={{ color: '#6a1b9a' }}>🌈</div>
          <div className="app-title">FACS 単色</div>
          <div className="app-desc">単色染色・PBS / 1:100 希釈タイマー</div>
        </a>
        <a href={`${base}ihc/`} className="app-card">
          <div className="app-icon timer">⏱️</div>
          <div className="app-title">Double IHC</div>
          <div className="app-desc">二重染色プロトコルタイマー</div>
        </a>
        <a href={`${base}dab/`} className="app-card">
          <div className="app-icon" style={{ color: '#8d4e1f' }}>🟤</div>
          <div className="app-title">IHC DAB</div>
          <div className="app-desc">免疫組織化学 (DAB発色)</div>
        </a>
        <a href={`${base}fluoro/`} className="app-card">
          <div className="app-icon" style={{ color: '#00897b' }}>🟢</div>
          <div className="app-title">IHC 蛍光</div>
          <div className="app-desc">免疫組織化学 (蛍光染色)</div>
        </a>
        <a href={`${base}ish/`} className="app-card">
          <div className="app-icon" style={{ color: '#9c27b0' }}>🧬</div>
          <div className="app-title">ISHpalette Timer</div>
          <div className="app-desc">Short hairpin amplifier</div>
        </a>
        <a href={`${base}rnascope/`} className="app-card">
          <div className="app-icon" style={{ color: '#c62828' }}>🔬</div>
          <div className="app-title">RNAscope RED</div>
          <div className="app-desc">2.5 HD Assay-Red (FFPE)</div>
        </a>
        <a href={`${base}msc/`} className="app-card">
          <div className="app-icon protocol">🧪</div>
          <div className="app-title">Protocol</div>
          <div className="app-desc">細胞培養（継代）プロトコル</div>
        </a>
        <a href={`${base}digest/`} className="app-card">
          <div className="app-icon" style={{ color: '#d84315' }}>🧫</div>
          <div className="app-title">組織消化 (P0)</div>
          <div className="app-desc">コラゲナーゼ処理・初代培養</div>
        </a>
        <a href={`${base}thaw/`} className="app-card">
          <div className="app-icon" style={{ color: '#0277bd' }}>❄️</div>
          <div className="app-title">細胞解凍</div>
          <div className="app-desc">立ち上げ・メディウム作成</div>
        </a>
        <a href={`${base}freeze/`} className="app-card">
          <div className="app-icon" style={{ color: '#00838f' }}>🧊</div>
          <div className="app-title">細胞凍結</div>
          <div className="app-desc">回収・カウント・緩徐凍結保存</div>
        </a>
        <a href={`${base}pellet/`} className="app-card">
          <div className="app-icon" style={{ color: '#3949ab' }}>🦴</div>
          <div className="app-title">軟骨ペレット</div>
          <div className="app-desc">軟骨分化ペレット培養</div>
        </a>
        <a href={`${base}home/#/logs`} className="app-card">
          <div className="app-icon" style={{ color: '#333' }}>📊</div>
          <div className="app-title">Data Logs</div>
          <div className="app-desc">記録・履歴一覧</div>
        </a>
      </div>
    </div>
  );
}
