// Account and shared-leaderboard state for the whole app.
//
// status:
//   "off"         no backend configured: browser-only game, as before
//   "loading"     backend configured, session not known yet
//   "anonymous"   not signed in (the default way to play)
//   "needs-name"  signed in for the first time, no display name chosen yet
//   "signed-in"   signed in with a profile
//
// Any backend failure degrades to local play; it never blocks the game.
import { useCallback, useEffect, useRef, useState } from "react";
import { backendConfigured } from "./config.js";
import {
  appendLocalRun, clearLocalRuns, displayNameFallback, importNotice,
  loadLocalRuns, migrationRows, sanitizeDisplayName, verifiedRow,
} from "./runs.js";

const OFFLINE_NOTICE = "Couldn't reach the leaderboard server. Your runs stay in this browser.";

export function useAccount() {
  const [status, setStatus] = useState(backendConfigured ? "loading" : "off");
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [board, setBoard] = useState(null); // shared leaderboard rows; null = unavailable
  const [myRuns, setMyRuns] = useState([]);
  const [notice, setNotice] = useState("");
  const backendRef = useRef(null);
  const userIdRef = useRef(undefined); // undefined = no auth event seen yet

  const refreshBoard = useCallback(async () => {
    try {
      setBoard(await backendRef.current.fetchLeaderboard());
    } catch (e) {
      console.warn("Could not load the shared leaderboard:", e);
      setBoard(null);
    }
  }, []);

  const refreshMyRuns = useCallback(async () => {
    try {
      setMyRuns(await backendRef.current.fetchMyRuns());
    } catch (e) {
      console.warn("Could not load run history:", e);
    }
  }, []);

  // Moves anonymous runs from this browser into the signed-in account.
  const importLocalRuns = useCallback(async () => {
    const rows = migrationRows(loadLocalRuns(localStorage));
    if (rows.length > 0) await backendRef.current.insertRuns(rows);
    clearLocalRuns(localStorage);
    if (rows.length > 0) setNotice(importNotice(rows.length));
  }, []);

  const applyUser = useCallback(async (nextUser) => {
    if (!nextUser) {
      setUser(null); setProfile(null); setMyRuns([]); setStatus("anonymous");
      return;
    }
    setUser(nextUser);
    let existing;
    try {
      existing = await backendRef.current.fetchProfile(nextUser.id);
    } catch (e) {
      console.warn("Could not load the account:", e);
      setNotice(OFFLINE_NOTICE);
      setStatus("anonymous");
      return;
    }
    if (!existing) { setStatus("needs-name"); return; }
    setProfile(existing);
    setStatus("signed-in");
    try {
      await importLocalRuns();
    } catch (e) {
      // Local runs stay where they are and are retried on the next visit.
      console.warn("Could not import local runs:", e);
    }
    await refreshMyRuns();
  }, [importLocalRuns, refreshMyRuns]);

  useEffect(() => {
    if (!backendConfigured) return;
    let cancelled = false;
    let unsubscribe = () => {};

    import("./backend.js").then(backend => {
      if (cancelled) return;
      backendRef.current = backend;
      refreshBoard();
      unsubscribe = backend.onAuthChange(nextUser => {
        // Token refreshes re-announce the same user; only react to a change.
        const nextId = nextUser?.id ?? null;
        if (userIdRef.current === nextId) return;
        userIdRef.current = nextId;
        // Deferred: Supabase must not be called from inside its own auth callback.
        setTimeout(() => { if (!cancelled) applyUser(nextUser); }, 0);
      });
    }).catch(e => {
      console.warn("Could not load the leaderboard backend:", e);
      if (!cancelled) setStatus("anonymous");
    });

    return () => { cancelled = true; unsubscribe(); };
  }, [applyUser, refreshBoard]);

  // Stores a finished run. Returns where it went: "account" or "local".
  const recordRun = useCallback(async (run) => {
    if (status === "signed-in") {
      try {
        await backendRef.current.insertRuns([verifiedRow(run)]);
        refreshBoard();
        refreshMyRuns();
        return "account";
      } catch (e) {
        console.warn("Could not save the run to the account:", e);
        setNotice(OFFLINE_NOTICE);
      }
    }
    appendLocalRun(localStorage, run);
    return "local";
  }, [status, refreshBoard, refreshMyRuns]);

  // First call creates the profile (and imports local runs); later calls rename.
  // Returns an error message, or "" on success.
  const saveName = useCallback(async (input) => {
    const name = sanitizeDisplayName(input);
    if (!name) return "Enter a display name.";
    try {
      const saved = await backendRef.current.saveProfile(user.id, name);
      setProfile(saved);
    } catch (e) {
      console.warn("Could not save the display name:", e);
      return "Couldn't save the name. Try again in a moment.";
    }
    if (status === "needs-name") {
      setStatus("signed-in");
      try {
        await importLocalRuns();
      } catch (e) {
        console.warn("Could not import local runs:", e);
      }
      await refreshMyRuns();
    }
    refreshBoard();
    return "";
  }, [user, status, importLocalRuns, refreshMyRuns, refreshBoard]);

  const signIn = useCallback(async () => {
    try {
      await backendRef.current.signInWithGitHub();
    } catch (e) {
      console.warn("Sign-in failed:", e);
      setNotice("Sign-in didn't start. You can keep playing without an account.");
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await backendRef.current.signOut();
    } catch (e) {
      console.warn("Sign-out failed:", e);
    }
  }, []);

  // Returns an error message, or "" on success.
  const deleteAccount = useCallback(async () => {
    try {
      await backendRef.current.deleteAccount();
      setNotice("Your display name, runs and sign-in record were deleted.");
      refreshBoard();
      return "";
    } catch (e) {
      console.warn("Could not delete the account:", e);
      return "Couldn't delete the account. Try again in a moment.";
    }
  }, [refreshBoard]);

  return {
    status, profile, board, myRuns, notice,
    suggestedName: displayNameFallback(user),
    recordRun, saveName, signIn, signOut, deleteAccount,
    dismissNotice: () => setNotice(""),
  };
}
