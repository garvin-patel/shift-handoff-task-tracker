import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useAppData } from "../appData";
import { timeAgo } from "../format";
import type { Notification, NotificationKind } from "../types";
import { useToast } from "./Toast";
import { Icon, type IconName } from "./ui";

const KIND_ICON: Record<NotificationKind, IconName> = { assigned: "userPlus", comment: "note", completed: "check", handoff: "handoff" };

// The bell: a red count of unread notifications, and a list that opens when clicked.
// It checks again on every live update (every 15 seconds) and pops up a message for new ones.
export default function NotificationBell({ align = "left" }: { align?: "left" | "right" }) {
  const { version } = useAppData();
  const toast = useToast();
  const nav = useNavigate();
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const seen = useRef<number | null>(null); // newest id we've already shown, so each new one pops up once
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.notifications().then((data) => {
      setItems(data.items);
      setUnread(data.unread);
      const newest = data.items[0]?.id ?? 0;
      if (seen.current !== null) {
        const fresh = data.items.filter((n) => n.id > seen.current! && !n.read_at);
        if (fresh.length === 1) toast(fresh[0].message);
        else if (fresh.length > 1) toast(`${fresh.length} new notifications`);
      }
      seen.current = Math.max(seen.current ?? 0, newest);
    }).catch(() => {});
  }, [version, toast]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current?.contains(e.target as Node) || setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  async function openItem(n: Notification) {
    setOpen(false);
    if (!n.read_at) {
      setItems((all) => all.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
      setUnread((u) => Math.max(0, u - 1));
      api.markNotificationRead(n.id).catch(() => {});
    }
    if (n.task_id) nav(`/tasks/${n.task_id}`);
    else if (n.handoff_id) nav("/handoff");
  }

  async function readAll() {
    const now = new Date().toISOString();
    setItems((all) => all.map((x) => ({ ...x, read_at: x.read_at ?? now })));
    setUnread(0);
    await api.markAllNotificationsRead().catch(() => {});
  }

  return (
    <div className={`bell align-${align}`} ref={ref}>
      <button className="icon-btn bell-button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} title="Notifications">
        <Icon name="bell" />
        {unread > 0 && <span className="bell-count">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <strong>Notifications</strong>
            {unread > 0 && <button className="link-btn" onClick={readAll}>Mark all as read</button>}
          </div>
          {items.length === 0 ? (
            <p className="bell-empty">Nothing yet. You'll hear here when a task is assigned to you or someone adds a note to yours.</p>
          ) : (
            <ul className="bell-list">
              {items.map((n) => (
                <li key={n.id}>
                  <button className={`bell-item ${n.read_at ? "" : "is-unread"}`} onClick={() => openItem(n)}>
                    <span className={`bell-icon kind-${n.kind}`}><Icon name={KIND_ICON[n.kind]} size={14} /></span>
                    <span className="bell-text">
                      <span>{n.message}</span>
                      <time>{timeAgo(n.created_at)}</time>
                    </span>
                    {!n.read_at && <span className="bell-dot" aria-label="Unread" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
