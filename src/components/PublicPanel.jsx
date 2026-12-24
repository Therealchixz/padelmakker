import { Link } from 'react-router-dom';
import '../styles/public-site.css';

/** Den mørke boks nederst på de offentlige sider: én ting, man kan gøre nu. */
export function PublicPanel({ title, copy = '', label, to }) {
  return (
    <section className="pm-pub-panel">
      <div>
        <h2>{title}</h2>
        {copy ? <p>{copy}</p> : null}
      </div>
      <Link to={to}>{label}</Link>
    </section>
  );
}
