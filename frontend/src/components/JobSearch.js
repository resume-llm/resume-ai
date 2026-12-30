import React, { useState } from "react";
import axios from "axios";

export default function JobSearch({ onSelect }) {
  const [title, setTitle] = useState("");
  const [jobs, setJobs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const search = async (event) => {
    event.preventDefault();
    if (busy || !title.trim()) return;
    setBusy(true);
    setJobs([]);
    setMessage("");
    try {
      const { data } = await axios.get("https://api.thejobsapi.com/v1/demo/jobs", {
        params: { title: title.trim(), limit: 5 },
        timeout: 10000,
      });
      const matches = data.jobs.filter(job =>
        job?.title && job.description_text?.trim() && /^https?:\/\//i.test(job.url)
      );
      setJobs(matches);
      if (!matches.length) setMessage("No matches in today's feed. Try another title or paste a description.");
    } catch {
      setMessage("Could not load jobs. Try again or paste a description.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="job-search">
      <summary>Find a US job description</summary>
      <p>Search 500 daily US postings from The <a href="https://thejobsapi.com/docs" target="_blank" rel="noreferrer">Jobs API</a>. Only the title and result limit are sent.</p>
      <form onSubmit={search}>
        <input className="kanban__input" aria-label="Job title" placeholder="Job title" value={title}
          disabled={busy} onChange={event => {
            setTitle(event.target.value);
            setJobs([]);
            setMessage("");
          }} />
        <button className="btn" disabled={busy || !title.trim()}>{busy ? "Searching…" : "Search"}</button>
      </form>
      <span role="status">{message}</span>
      {jobs.map(job => (
        <div key={job.id}>
          <a href={job.url} target="_blank" rel="noreferrer">{job.title} at {job.organization}</a>
          <button type="button" className="btn" onClick={() => onSelect(job)}>Use description</button>
        </div>
      ))}
    </details>
  );
}
