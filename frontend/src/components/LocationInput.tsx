import { useEffect, useId, useState } from "react";
import { api } from "../api/client";

// A text box for "Room 312", "Lobby"... that suggests places your team has used before.
export default function LocationInput({ value, onChange, autoFocus, onBlur, onEnter }: {
  value: string; onChange: (v: string) => void; autoFocus?: boolean; onBlur?: () => void; onEnter?: () => void;
}) {
  const listId = useId();
  const [suggestions, setSuggestions] = useState<string[]>([]);
  useEffect(() => { api.locations().then(setSuggestions).catch(() => {}); }, []);
  return (
    <>
      <input value={value} onChange={(e) => onChange(e.target.value)} list={listId} maxLength={100}
        placeholder="e.g. Room 312, Lobby, Pool" autoFocus={autoFocus} onBlur={onBlur} aria-label="Location"
        onKeyDown={(e) => { if (e.key === "Enter" && onEnter) { e.preventDefault(); onEnter(); } }} />
      <datalist id={listId}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
    </>
  );
}
