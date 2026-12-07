import { Link } from 'react-router-dom';

export function ReviewerPage() {
  return (
    <section className="centered-stage">
      <div className="card-box">
        <h1>Reviewer desk</h1>
        <p>Drop today&apos;s encrypted case file here to begin review.</p>
        <p>
          <Link to="/issuer">No file? Generate a demo file</Link>
        </p>
      </div>
    </section>
  );
}
