import { useEffect, useRef, useState } from "react";

let scriptPromise;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => {
      if (window.turnstile) resolve(window.turnstile);
      else { scriptPromise = null; reject(new Error("Cloudflare widget unavailable")); }
    };
    script.onerror = () => { scriptPromise = null; reject(new Error("Cloudflare unavailable")); };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export default function TurnstileWidget({ siteKey, action, onToken }) {
  const container = useRef(null);
  const callback = useRef(onToken);
  const [error, setError] = useState(false);
  callback.current = onToken;

  useEffect(() => {
    let active = true;
    let widgetId;
    setError(false);
    loadTurnstile().then((turnstile) => {
      if (!active || !container.current) return;
      widgetId = turnstile.render(container.current, {
        sitekey: siteKey,
        action,
        theme: "light",
        callback: (token) => callback.current(token),
        "expired-callback": () => callback.current(""),
        "error-callback": () => { callback.current(""); setError(true); }
      });
    }).catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      callback.current("");
      if (widgetId !== undefined && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [siteKey, action]);

  return <div aria-label="Protection du formulaire">
    <div ref={container} />
    {error && <p role="alert" className="mt-2 text-xs text-red-600">La protection du formulaire ne charge pas. Rechargez la page.</p>}
  </div>;
}
