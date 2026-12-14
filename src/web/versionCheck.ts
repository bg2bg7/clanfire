declare const __CLANFIRE_BUILD__: string | undefined;

const RELOAD_GUARD_KEY = "clanfire_reloaded_build";

/**
 * Returns the build identifier injected by scripts/build-web.ts, or "dev" when
 * running via the local dev server or unit tests.
 */
export function getBuildId(): string {
  return typeof __CLANFIRE_BUILD__ === "string" && __CLANFIRE_BUILD__.length > 0
    ? __CLANFIRE_BUILD__
    : "dev";
}

function reloadWithCacheBust(targetBuild: string): void {
  try {
    sessionStorage.setItem(RELOAD_GUARD_KEY, targetBuild);
  } catch {
    // ignore storage errors in private browsing
  }
  const url = new URL(window.location.href);
  url.searchParams.set("_cb", targetBuild);
  window.location.replace(url.toString());
}

function showUpdateButton(containerSelector: string, targetBuild: string): void {
  if (document.getElementById("btn-update-reload")) return;
  const host = document.querySelector(containerSelector);
  if (!host) return;
  const btn = document.createElement("button");
  btn.id = "btn-update-reload";
  btn.type = "button";
  btn.className = "btn btn-sm btn-accent";
  btn.title = "A newer version of Clanfire is live — click to reload";
  btn.textContent = "Update Ready ↻";
  btn.addEventListener("click", () => reloadWithCacheBust(targetBuild));
  host.prepend(btn);
}

/**
 * Checks ./version.json against the compiled __CLANFIRE_BUILD__ hash so users
 * returning to GitHub Pages never stay stuck on a stale cached HTML/JS bundle.
 *
 * - On initial page load (before gameplay starts), automatically reloads once
 *   with a cache-busting query param (guarded via sessionStorage).
 * - If a newer deploy arrives while a tab is already open mid-match/editing,
 *   displays a non-intrusive "Update Ready ↻" button in the top bar instead of
 *   interrupting the session.
 */
export function startVersionCheck(opts: {
  containerSelector: string;
  isMidSession: () => boolean;
}): void {
  // Strip any temporary cache-bust query param from the address bar
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("_cb")) {
      url.searchParams.delete("_cb");
      window.history.replaceState(null, "", url.toString());
    }
  } catch {
    // ignore
  }

  const currentBuild = getBuildId();
  if (currentBuild === "dev") return;

  const check = async (allowAutoReload: boolean) => {
    try {
      const res = await fetch(`./version.json?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { build?: string };
      const remoteBuild = data.build;
      if (!remoteBuild || remoteBuild === currentBuild) return;

      let alreadyReloadedFor = "";
      try {
        alreadyReloadedFor = sessionStorage.getItem(RELOAD_GUARD_KEY) ?? "";
      } catch {
        // ignore
      }

      if (allowAutoReload && !opts.isMidSession() && alreadyReloadedFor !== remoteBuild) {
        reloadWithCacheBust(remoteBuild);
      } else {
        showUpdateButton(opts.containerSelector, remoteBuild);
      }
    } catch {
      // Offline or transient network error — ignore silently
    }
  };

  void check(true);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void check(false);
    }
  });
}
