import { Archive, FileText, Flag, LogOut, Settings as SettingsIcon, Trash2, Users } from "lucide-react";
import { store, type ViewKind } from "@/lib/store";
import { useStoreVersion } from "@/lib/hooks";
import { cn } from "cn";
import { Button } from "@/components/ui/button";

const ITEMS: { k: ViewKind; label: string; Icon: typeof FileText }[] = [
  { k: "notes", label: "Notes", Icon: FileText },
  { k: "priority", label: "Priority", Icon: Flag },
  { k: "archived", label: "Archived", Icon: Archive },
  { k: "trash", label: "Trash", Icon: Trash2 },
  { k: "shared", label: "Shared with me", Icon: Users },
];

const STATUS = {
  saved: "Saved on this device",
  syncing: "Syncing…",
  synced: "Synced",
  auth: "Sign in again to sync",
} as const;

export function Sidebar({
  kind,
  onPick,
  onSettings,
  onSignOut,
  onReauth,
}: {
  kind: ViewKind;
  onPick: (k: ViewKind) => void;
  onSettings: () => void;
  onSignOut: () => void;
  onReauth: () => void;
}) {
  useStoreVersion();
  const counts = store.counts();
  const status = store.status;

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-10 items-center px-3 text-sm font-semibold">Scholar's Library</div>
      <nav aria-label="Views" className="flex flex-col gap-0.5 px-2">
        {ITEMS.map(({ k, label, Icon }) => (
          <button
            key={k}
            type="button"
            aria-current={kind === k ? "page" : undefined}
            onClick={() => onPick(k)}
            className={cn(
              "flex h-7 items-center gap-2 rounded-md px-2 text-sm hover:bg-sidebar-accent",
              kind === k && "bg-sidebar-accent font-medium",
            )}
          >
            <Icon className="size-4" strokeWidth={1.5} />
            <span className="flex-1 text-left">{label}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{counts[k]}</span>
          </button>
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-2 border-t border-sidebar-border p-3">
        <div role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
          <span
            aria-hidden
            className={cn(
              "size-1.5 rounded-full",
              status === "synced" && "bg-success",
              status === "syncing" && "bg-warning",
              status === "saved" && "bg-status-backlog",
              status === "auth" && "bg-destructive",
            )}
          />
          {STATUS[status]}
          {status === "auth" && (
            <Button size="sm" variant="link" className="h-auto p-0 text-xs" onClick={onReauth}>
              Sign in
            </Button>
          )}
        </div>
        <div className="flex items-center gap-1">
          <span className="flex-1 truncate text-xs">{store.user.name}</span>
          <Button variant="ghost" size="icon" aria-label="Settings" onClick={onSettings}>
            <SettingsIcon className="size-4" strokeWidth={1.5} />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Sign out" onClick={onSignOut}>
            <LogOut className="size-4" strokeWidth={1.5} />
          </Button>
        </div>
      </div>
    </div>
  );
}
