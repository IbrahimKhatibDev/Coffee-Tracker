// Browser-API helpers that keep the installed app dependable: a screen wake
// lock for the timer, a request for persistent storage, and the service worker
// with its "new version" toast. Nothing here knows about brews.
//
// Every API is feature-detected and every failure is swallowed, so the app
// behaves exactly as before where a browser doesn't support something.

const safety = (() => {
  // -------------------- KEEP SCREEN AWAKE --------------------

  let screenLock = null;
  let wantScreenAwake = false;
  let requestingLock = false;

  const requestScreenLock = async () => {
    if (
      !wantScreenAwake ||
      screenLock ||
      requestingLock ||
      !("wakeLock" in navigator)
    ) {
      return;
    }

    requestingLock = true;
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (!wantScreenAwake) {
        // The timer was stopped while the request was pending
        lock.release().catch(() => {});
        return;
      }
      screenLock = lock;
      // Browsers drop the lock when the app is backgrounded
      lock.addEventListener("release", () => {
        if (screenLock === lock) screenLock = null;
      });
    } catch {
      // Unsupported, refused or low battery: the timer still works
    } finally {
      requestingLock = false;
    }
  };

  const keepScreenAwake = () => {
    wantScreenAwake = true;
    requestScreenLock();
  };

  const allowScreenSleep = () => {
    wantScreenAwake = false;
    const lock = screenLock;
    screenLock = null;
    lock?.release().catch(() => {});
  };

  // Take the lock back when the app returns to the foreground mid-shot
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") requestScreenLock();
  });

  // -------------------- PERSISTENT STORAGE --------------------

  let askedForPersistence = false;

  // Ask the browser not to clear brews and photos when space runs low.
  // Chrome and Safari decide silently; Firefox may ask once.
  const requestPersistentStorage = async () => {
    if (askedForPersistence) return;
    askedForPersistence = true;
    try {
      if (!navigator.storage?.persist) return;
      if (await navigator.storage.persisted()) return;
      await navigator.storage.persist();
    } catch {
      // Not available here
    }
  };

  // -------------------- SERVICE WORKER & UPDATE TOAST --------------------

  const startServiceWorker = () => {
    if (!("serviceWorker" in navigator)) return;

    const toast = document.getElementById("updateToast");
    const refreshButton = document.getElementById("updateRefresh");
    const dismissButton = document.getElementById("updateDismiss");

    // The first install also fires "controllerchange"; only a swap from an
    // older worker means there is an update to announce
    const hadController = Boolean(navigator.serviceWorker.controller);
    let registration = null;

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && toast) toast.hidden = false;
    });

    // Never reload on its own: that would wipe a running timer
    refreshButton?.addEventListener("click", () => location.reload());
    dismissButton?.addEventListener("click", () => {
      if (toast) toast.hidden = true;
    });

    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("sw.js")
        .then((reg) => {
          registration = reg;
        })
        .catch(() => {});
    });

    // An installed app resumes rather than reloads, so it would rarely check
    // for a new version by itself
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        registration?.update().catch(() => {});
      }
    });
  };

  startServiceWorker();

  return { keepScreenAwake, allowScreenSleep, requestPersistentStorage };
})();
