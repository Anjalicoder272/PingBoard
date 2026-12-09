import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="center-screen">
      <div className="empty">
        <div className="mono faint" style={{ fontSize: 13 }}>404</div>
        <h3>This page went down. Permanently.</h3>
        <p>The link may be broken, or the page was removed.</p>
        <Link to="/" className="btn">Go home</Link>
      </div>
    </div>
  );
}
