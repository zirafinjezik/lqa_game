import { useState } from "react";
import { C, css } from "../theme.js";
import { NAME_MAX } from "../lib/runs.js";
import { TAXONOMY_VERSION } from "../lib/config.js";

const link = { background: "none", border: "none", padding: 0, color: C.textMute, fontSize: 13, textDecoration: "underline", cursor: "pointer" };
const input = { background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, padding: "10px 12px", fontSize: 13, flex: 1, outline: "none", minWidth: 0 };
const errorText = { color: C.error, fontSize: 12, marginTop: 8 };

function NameForm({ initial, submitLabel, onSubmit, onCancel }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(await onSubmit(name));
    setBusy(false);
  };

  return (
    <>
      <div style={{ display: "flex", gap: 10 }}>
        <input
          style={input}
          aria-label="Display name"
          maxLength={NAME_MAX}
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === "Enter" && submit()}
        />
        <button style={{ ...css.btn, opacity: name.trim() && !busy ? 1 : 0.35 }} onClick={submit}>{submitLabel}</button>
        {onCancel && <button style={css.btnGhost} onClick={onCancel}>Cancel</button>}
      </div>
      {error && <div style={errorText}>{error}</div>}
    </>
  );
}

function RunHistory({ runs }) {
  if (runs.length === 0) return null;
  return (
    <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
      <div style={css.label}>Your last runs</div>
      {runs.map(r => {
        const counts = r.verified && r.taxonomy_version === TAXONOMY_VERSION;
        return (
          <div key={r.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0", color: C.textMid }}>
            <span>{new Date(r.played_at).toLocaleDateString()}</span>
            <span style={{ color: C.textMute, fontSize: 12 }}>{counts ? "counts for the leaderboard" : "history only"}</span>
            <span style={{ color: C.primary, fontWeight: 800 }}>{r.score}</span>
          </div>
        );
      })}
    </div>
  );
}

// place: "home" shows only what a returning or newly signed-in player needs;
// "result" is where the sign-in link and the account controls live.
export default function AccountPanel({ account, place }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const { status, profile, notice } = account;

  const noticeCard = notice && (
    <div style={{ ...css.card, textAlign: "left", fontSize: 13, color: C.textMid, display: "flex", justifyContent: "space-between", gap: 12 }} role="status">
      <span>{notice}</span>
      <button style={link} onClick={account.dismissNotice}>Dismiss</button>
    </div>
  );

  if (status === "anonymous") {
    return (
      <>
        {noticeCard}
        {place === "result" && (
          <div style={{ marginTop: 20 }}>
            <button style={link} onClick={account.signIn}>Sign in with GitHub to keep your run history</button>
          </div>
        )}
      </>
    );
  }

  if (status === "needs-name") {
    return (
      <div style={{ ...css.card, textAlign: "left" }}>
        <label style={css.label}>Choose your leaderboard name</label>
        <NameForm initial={account.suggestedName} submitLabel="Save" onSubmit={account.saveName} />
        <div style={{ fontSize: 12, color: C.textMute, marginTop: 10 }}>
          This name is public on the leaderboard. You can change it later. <button style={{ ...link, fontSize: 12 }} onClick={account.signOut}>Sign out instead</button>
        </div>
      </div>
    );
  }

  if (status !== "signed-in") return noticeCard || null;

  if (place === "home") {
    return (
      <>
        {noticeCard}
        <div style={{ fontSize: 13, color: C.textMute, marginBottom: 16 }}>
          Signed in as <strong style={{ color: C.textMid }}>{profile.display_name}</strong> · <button style={link} onClick={account.signOut}>Sign out</button>
        </div>
      </>
    );
  }

  const remove = async () => {
    const error = await account.deleteAccount();
    setDeleteError(error);
    if (!error) setConfirming(false);
  };

  return (
    <>
      {noticeCard}
      <div style={{ ...css.card, textAlign: "left", marginTop: 16 }}>
        <div style={css.label}>Your account</div>
        {editing ? (
          <NameForm
            initial={profile.display_name}
            submitLabel="Save"
            onSubmit={async name => { const error = await account.saveName(name); if (!error) setEditing(false); return error; }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <span style={{ fontSize: 14, color: C.text }}>Signed in as <strong>{profile.display_name}</strong></span>
            <span style={{ display: "flex", gap: 14 }}>
              <button style={link} onClick={() => setEditing(true)}>Change name</button>
              <button style={link} onClick={account.signOut}>Sign out</button>
              <button style={link} onClick={() => setConfirming(true)}>Delete my data</button>
            </span>
          </div>
        )}
        {confirming && (
          <div style={{ marginTop: 12, padding: 12, background: C.errorBg, borderRadius: 8, fontSize: 13, color: C.text }}>
            Delete your display name, all your runs and your sign-in record? This can't be undone.
            <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
              <button style={css.btn} onClick={remove}>Delete everything</button>
              <button style={css.btnGhost} onClick={() => { setConfirming(false); setDeleteError(""); }}>Cancel</button>
            </div>
            {deleteError && <div style={errorText}>{deleteError}</div>}
          </div>
        )}
        <RunHistory runs={account.myRuns} />
      </div>
    </>
  );
}
