'use client';

import type { ReactNode } from 'react';
import { percent } from '@/lib/format';
import type { Candidate } from '@/lib/types';

/** The paper itself: perforated top edge, title and serial number. */
export function BallotPaper({ title, serial, children }: { title: string; serial?: string; children: ReactNode }) {
  return (
    <div className="ballot-wrap">
      <section className="ballot" aria-label={`Ballot: ${title}`}>
        <div className="ballot-head">
          <h2>{title}</h2>
          {serial && <span className="ballot-serial">{serial}</span>}
        </div>
        {children}
      </section>
    </div>
  );
}

function Cross() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden>
      <path d="M5 5.5 19 18.5" />
      <path d="M19 5 5.5 19" />
    </svg>
  );
}

type ChoicesProps = {
  name: string;
  candidates: { id: number; name: string }[];
  selected: number | null;
  /** Omit to render a read-only ballot. */
  onSelect?: (id: number) => void;
  disabled?: boolean;
};

/** Candidate rows with a box to mark. Rendered as a radio group when selectable. */
export function BallotChoices({ name, candidates, selected, onSelect, disabled }: ChoicesProps) {
  const interactive = Boolean(onSelect) && !disabled;
  return (
    <ol className="ballot-list" role={interactive ? 'radiogroup' : undefined} aria-label="Candidates">
      {candidates.map((c, index) => {
        const inner = (
          <>
            <span className="ballot-num">{index + 1}</span>
            <span className="ballot-name">{c.name || <span style={{ opacity: 0.45 }}>Candidate name</span>}</span>
          </>
        );
        return (
          <li key={c.id}>
            {interactive ? (
              <label className="ballot-row">
                <input
                  type="radio"
                  className="sr-only"
                  name={name}
                  checked={selected === c.id}
                  onChange={() => onSelect?.(c.id)}
                />
                {inner}
                <span className="ballot-box">
                  <Cross />
                </span>
              </label>
            ) : (
              <div className={`ballot-row is-disabled ${selected === c.id ? 'is-marked' : ''}`}>
                {inner}
                <span className="ballot-box">
                  <Cross />
                </span>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

type TallyProps = {
  candidates: Candidate[];
  totalVotes: number;
  leaders: number[];
  /** True once voting has closed, so leaders are labelled as the result. */
  final?: boolean;
};

export function Tally({ candidates, totalVotes, leaders, final }: TallyProps) {
  const tied = leaders.length > 1;
  return (
    <ol className="tally">
      {candidates.map((c) => {
        const share = percent(c.voteCount, totalVotes);
        const leading = leaders.includes(c.id);
        return (
          <li key={c.id} className={`tally-row ${leading ? 'is-leading' : ''}`}>
            <div className="tally-top">
              <span className="tally-name">
                {c.name}
                {final && leading && <span className="tag">{tied ? 'Tied' : 'Winner'}</span>}
              </span>
              <span className="tally-count">
                {c.voteCount} {c.voteCount === 1 ? 'vote' : 'votes'}, {share}%
              </span>
            </div>
            <div className="tally-track">
              <div className="tally-fill" style={{ width: `${share}%` }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
