import { useEffect, useRef, useState } from "react";
import { Mail, X } from "lucide-react";

export function ResearchInbox({ project }: { project: string }) {
  const panel = useRef<HTMLDialogElement>(null);
  const viewer = useRef<HTMLIFrameElement>(null);
  const key = "aw-inbox-opened/" + project;
  const [active, setActive] = useState(
    () =>
      localStorage.getItem(key) === "1" ||
      Object.keys(localStorage).some((k) => k.startsWith("aw-watch-v1/")),
  );
  const [changed, setChanged] = useState(false);
  const [badge, setBadge] = useState("");
  useEffect(() => {
    if (!badge) return;
    const original =
      document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const icon = document.createElement("link");
    icon.rel = "icon";
    icon.type = "image/png";
    icon.href = badge;
    if (original) original.replaceWith(icon);
    else document.head.append(icon);
    return () => {
      if (original) icon.replaceWith(original);
      else icon.remove();
    };
  }, [badge]);
  const [count, setCount] = useState(0);
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (
        event.origin !== location.origin ||
        event.source !== viewer.current?.contentWindow
      )
        return;
      if (
        event.data?.type === "research-unread" &&
        Number.isSafeInteger(event.data.count)
      ) {
        const { icon, count, changed } = event.data;
        if (
          typeof icon === "string" &&
          icon.length < 32000 &&
          icon.startsWith("data:image/png;base64,")
        )
          setBadge(count || changed ? icon : "");
        setCount(event.data.count);
        setChanged(event.data.changed === true);
      }
    }
    function refresh() {
      viewer.current?.contentWindow?.postMessage(
        "refresh-inbox",
        location.origin,
      );
    }
    function added(e: StorageEvent) {
      if (e.key?.startsWith("aw-watch-v1/") && e.newValue) setActive(true);
    }
    window.addEventListener("storage", added);
    window.addEventListener("message", receive);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", added);
      window.removeEventListener("message", receive);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return (
    <>
      <button
        type="button"
        title={changed ? "New activity · Research inbox" : "Research inbox"}
        aria-label={`Research inbox, ${count} unread${changed ? ", new activity" : ""}`}
        onClick={() => {
          localStorage.setItem(key, "1");
          setActive(true);
          panel.current?.showModal();
          viewer.current?.contentWindow?.postMessage(
            "open-inbox",
            location.origin,
          );
        }}
      >
        <Mail size={16} />
        {count > 0 && <strong>{count}</strong>}
        {changed && (
          <span
            aria-hidden="true"
            style={{
              width: 8,
              height: 8,
              background: "#4075c4",
              borderRadius: "50%",
            }}
          />
        )}
      </button>
      <details style={{ position: "relative" }}>
        <summary style={{ cursor: "pointer" }}>Inbox</summary>
        <div
          style={{
            position: "absolute",
            right: 0,
            top: "100%",
            zIndex: 30,
            background: "var(--paper)",
            color: "var(--ink)",
            border: "1px solid var(--line)",
            padding: 10,
            borderRadius: 8,
            minWidth: 190,
          }}
        >
          <a
            href="/ResearchInbox.html"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open inbox in new tab ↗
          </a>
        </div>
      </details>
      <dialog
        ref={panel}
        aria-label="Research inbox"
        style={{
          width: "min(740px,94vw)",
          height: "min(800px,90vh)",
          padding: 0,
          border: 0,
          borderRadius: 16,
          background: "var(--paper)",
          color: "var(--ink)",
        }}
      >
        <button
          style={{ position: "absolute", right: 12, top: 8 }}
          aria-label="Close inbox"
          onClick={() => panel.current?.close()}
        >
          <X size={16} />
        </button>
        <a
          href="/ResearchInbox.html"
          target="_blank"
          rel="noopener noreferrer"
          style={{ position: "absolute", left: 16, top: 12 }}
        >
          Open inbox in new tab ↗
        </a>
        {active && (
          <iframe
            ref={viewer}
            title="Research notes"
            style={{
              width: "100%",
              height: "calc(100% - 42px)",
              marginTop: 40,
              border: 0,
            }}
            src={"/ResearchInbox.html?project=" + encodeURIComponent(project)}
          />
        )}
      </dialog>
    </>
  );
}
