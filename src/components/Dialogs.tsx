import { useEffect, useState } from "react";
import type { Snapshot } from "../../shared/history";
import { store } from "@/lib/store";
import { formatDate } from "@/lib/hooks";
import { updateSettings, useSettings } from "@/lib/settings";
import { exportAll, importFile } from "@/lib/backup";
import { changePassword } from "@/lib/api";
import { BLOCKED, IOS_HINT, disablePush, enablePush, iosHint, permission } from "@/lib/push";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

export function ConfirmDialog({
  open,
  title,
  body,
  action,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  body: string;
  action: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="flex flex-col">
        <span className="text-sm font-medium">{label}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <form
      className="flex flex-col gap-2 py-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
          await changePassword(current, next);
          setCurrent("");
          setNext("");
          setMsg({ ok: true, text: "Password changed." });
        } catch (err) {
          setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not change the password. Try again." });
        } finally {
          setBusy(false);
        }
      }}
    >
      <span className="text-sm font-medium">Change password</span>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          Current password
          <Input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          New password
          <Input type="password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" variant="secondary" disabled={busy}>
          Change password
        </Button>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
            {msg.text}
          </p>
        )}
      </div>
    </form>
  );
}

function Notifications() {
  const s = useSettings();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const ios = iosHint();

  useEffect(() => {
    void permission().then((p) => p === "denied" && setMsg(BLOCKED));
  }, []);
  return (
    <div>
      <Row label="Notifications on this device" hint="A task with a due time sends a reminder at that time.">
        <Switch
          aria-label="Notifications on this device"
          checked={s.notify}
          disabled={busy}
          onCheckedChange={async (on) => {
            setBusy(true);
            setMsg(null);
            if (on) setMsg(await enablePush(true));
            else await disablePush();
            setBusy(false);
          }}
        />
      </Row>
      {(ios || msg) && (
        <div className="flex flex-col gap-1 pb-2">
          {ios && <p className="text-xs text-muted-foreground">{IOS_HINT}</p>}
          {msg && (
            <p role="alert" className="text-xs text-destructive">
              {msg}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function SettingsDialog({ open, onClose, onSignOutAll }: { open: boolean; onClose: () => void; onSignOutAll: () => void }) {
  const s = useSettings();
  const [confirmAll, setConfirmAll] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>These settings stay on this device.</DialogDescription>
        </DialogHeader>
        <div className="divide-y">
          <Row label="Title source" hint="Where the list gets each note title.">
            <Select value={s.titleSource} onValueChange={(v) => updateSettings({ titleSource: v as typeof s.titleSource })}>
              <SelectTrigger aria-label="Title source" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="field">Separate field</SelectItem>
                <SelectItem value="firstLine">First line of body</SelectItem>
              </SelectContent>
            </Select>
          </Row>
          <Row label="Show preview in list">
            <Switch aria-label="Show preview in list" checked={s.showPreview} onCheckedChange={(v) => updateSettings({ showPreview: v })} />
          </Row>
          <Row label="Show date in list">
            <Switch aria-label="Show date in list" checked={s.showDate} onCheckedChange={(v) => updateSettings({ showDate: v })} />
          </Row>
          <Row label="Date shown">
            <Select value={s.dateShown} onValueChange={(v) => updateSettings({ dateShown: v as typeof s.dateShown })}>
              <SelectTrigger aria-label="Date shown" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="edited">Edited</SelectItem>
                <SelectItem value="created">Created</SelectItem>
              </SelectContent>
            </Select>
          </Row>
          <Row label="Theme">
            <Select value={s.theme} onValueChange={(v) => updateSettings({ theme: v as typeof s.theme })}>
              <SelectTrigger aria-label="Theme" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="dark">Dark</SelectItem>
                <SelectItem value="light">Light</SelectItem>
                <SelectItem value="system">System</SelectItem>
              </SelectContent>
            </Select>
          </Row>
          <Notifications />
          <Row label="Backup" hint="A zip of your notes and images. Import adds new notes from a zip or a decrypted Standard Notes backup.">
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => void exportAll()}>
                Export all notes
              </Button>
              <label className={buttonVariants({ size: "sm", variant: "secondary", className: "cursor-pointer focus-within:ring-[3px] focus-within:ring-ring/50" })}>
                Import notes
                <input
                  type="file"
                  accept=".zip,.json,.txt,application/zip,application/json,text/plain"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void importFile(f);
                  }}
                />
              </label>
            </div>
          </Row>
        </div>
        <section aria-labelledby="settings-account" className="border-t pt-3">
          <h3 id="settings-account" className="text-sm font-semibold">
            Account
          </h3>
          <div className="divide-y">
            <ChangePassword />
            <Row label="Sign out all devices" hint="Each device must sign in again to sync. Its notes stay on it.">
              <Button size="sm" variant="secondary" onClick={() => setConfirmAll(true)}>
                Sign out all devices
              </Button>
            </Row>
          </div>
        </section>
        <ConfirmDialog
          open={confirmAll}
          title="Sign out all devices?"
          body="This device and every other device sign out. Each device must sign in again to sync. The notes on each device stay there."
          action="Sign out all"
          onClose={() => setConfirmAll(false)}
          onConfirm={onSignOutAll}
        />
      </DialogContent>
    </Dialog>
  );
}

export function HistoryDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const [snaps, setSnaps] = useState<Snapshot[] | null>(null);

  useEffect(() => {
    setSnaps(null);
    if (id) void store.history(id).then(setSnaps);
  }, [id]);

  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[80dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>History</DialogTitle>
          <DialogDescription>Restore adds the old text as a new edit. Nothing is removed.</DialogDescription>
        </DialogHeader>
        {!snaps ? (
          <p className="text-muted-foreground">Loading…</p>
        ) : snaps.length === 0 ? (
          <p className="text-muted-foreground">No history yet.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {snaps.map((s) => (
              <li key={s.at} className="flex items-start gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-muted-foreground">{formatDate(s.at)}</div>
                  <div className="truncate text-sm font-medium">{s.title || "(no title)"}</div>
                  <div className="line-clamp-3 whitespace-pre-wrap break-words font-mono text-xs">{s.body || "(empty)"}</div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    store.setText(id!, "title", s.title);
                    store.setText(id!, "body", s.body);
                    onClose();
                  }}
                >
                  Restore
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
