import { NavLink, Route, Routes } from 'react-router-dom';
import { ReviewerPage } from './pages/ReviewerPage';
import { IssuerPage } from './pages/IssuerPage';
import { ResultsPage } from './pages/ResultsPage';

export function App() {
  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="site-header-inner">
          <NavLink to="/" className="site-brand">
            Refund Review Desk
          </NavLink>
          <nav className="site-nav" aria-label="Primary navigation">
            <NavLink
              to="/"
              end
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              Reviewer
            </NavLink>
            <NavLink
              to="/issuer"
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              Issuer demo
            </NavLink>
            <NavLink
              to="/results"
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              Results
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="main-content">
        <Routes>
          <Route path="/" element={<ReviewerPage />} />
          <Route path="/issuer" element={<IssuerPage />} />
          <Route path="/results" element={<ResultsPage />} />
        </Routes>
      </main>
    </div>
  );
}

