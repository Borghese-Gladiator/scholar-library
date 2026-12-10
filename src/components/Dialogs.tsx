import { useEffect, useState } from "react";
import type { Snapshot } from "../../shared/history";
import { store } from "@/lib/store";
import { formatDate } from "@/lib/hooks";
import { updateSettings, useSettings } from "@/lib/settings";
import { exportAll, importFile } from "@/lib/backup";
import { Button, buttonVariants } from "@/components/ui/button";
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

export function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useSettings();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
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
