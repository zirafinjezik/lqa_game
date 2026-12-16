import { C, css } from "../theme.js";

export default function Leaderboard({ entries, title = "🏆 Leaderboard", emptyText = "No scores yet." }) {
  if (entries.length === 0) return <div style={{ ...css.card, color: C.textMute, fontSize: 13 }}>{emptyText}</div>;
  return (
    <div style={{ ...css.card, textAlign: "left" }}>
      <div style={css.label}>{title}</div>
      {entries.slice(0, 10).map((entry, i) => (
        <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: i < Math.min(entries.length, 10) - 1 ? `1px solid ${C.border}` : "none" }}>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <span style={{ color: i === 0 ? "#e91e8c" : i === 1 ? C.accent : i === 2 ? C.warn : C.textMute, fontWeight: 800, fontSize: 14, minWidth: 24 }}>{i + 1}.</span>
            <span style={{ color: C.text, fontSize: 14 }}>{entry.name}</span>
          </div>
          <span style={{ color: C.primary, fontWeight: 900, fontSize: 17, fontFamily: "Georgia, serif" }}>{entry.score}</span>
        </div>
      ))}
    </div>
  );
}

// shared: rows from the public leaderboard, or null when there is no backend
// (or it can't be reached). local: scores saved by name in this browser.
export function Boards({ shared, local, showEmptyShared = false }) {
  if (!shared) return local.length > 0 || showEmptyShared ? <Leaderboard entries={local} /> : null;
  return (
    <>
      {(shared.length > 0 || showEmptyShared) && (
        <Leaderboard entries={shared} emptyText="No runs on the leaderboard yet. Sign in and play one to take the top spot." />
      )}
      {local.length > 0 && <Leaderboard entries={local} title="On this device" />}
    </>
  );
}
