self.addEventListener("push", (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(d.title || "Reminder", { body: d.body, tag: d.tag, data: { noteId: d.noteId } }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = "/?note=" + encodeURIComponent((e.notification.data && e.notification.data.noteId) || "");
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (all) => {
      const win = all[0];
      if (!win) return self.clients.openWindow(url);
      await win.focus();
      return Promise.resolve(win.navigate(url)).catch(() => self.clients.openWindow(url));
    }),
  );
});
