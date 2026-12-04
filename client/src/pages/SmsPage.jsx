import { useEffect, useState } from "react";
import { Check, ChevronDown, Copy, Inbox, MessageSquare, Phone, RefreshCcw, Send, Settings2 } from "lucide-react";
import toast from "react-hot-toast";
import api from "../lib/api.js";
import { formatDate } from "../lib/format.js";
import { useAuth } from "../hooks/useAuth.jsx";

const messageStatuses = { received: "reçu", read: "lu", queued: "en attente", sent: "envoyé", delivered: "livré", failed: "échec" };

export default function SmsPage() {
  const { isAdmin, isCommercial } = useAuth();
  const canWrite = isAdmin || isCommercial;
  const [settings, setSettings] = useState({ displayPhoneNumber: "", isActive: false, providerReady: false, webhookUrl: "" });
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = conversations.find(item => item.id === selectedId);
  const connected = settings.isActive && settings.providerReady;

  async function refresh() {
    const [config, list] = await Promise.all([api.get("/sms/settings"), api.get("/sms/conversations")]);
    setSettings(config.data);
    setConversations(list.data);
    setSelectedId(current => list.data.some(item => item.id === current) ? current : list.data[0]?.id || null);
    setError("");
  }

  useEffect(() => { refresh().catch(() => setError("Chargement SMS impossible.")).finally(() => setLoading(false)); }, []);
  useEffect(() => {
    if (!selectedId) { setMessages([]); return; }
    api.get(`/sms/conversations/${selectedId}/messages`).then(({ data }) => {
      setMessages(data);
      setConversations(items => items.map(item => item.id === selectedId ? { ...item, unreadCount: 0 } : item));
    }).catch(() => setError("Impossible de charger la conversation."));
  }, [selectedId]);

  async function save(event) {
    event.preventDefault(); setBusy(true);
    try {
      const { data } = await api.put("/sms/settings", {
        displayPhoneNumber: settings.displayPhoneNumber.trim(), isActive: settings.isActive
      });
      setSettings(data); toast.success("Connexion SMS enregistrée.");
    } catch (err) { toast.error(err.response?.data?.message || "Enregistrement impossible."); }
    finally { setBusy(false); }
  }

  async function send(event) {
    event.preventDefault();
    if (!selected || !connected || !reply.trim()) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/sms/conversations/${selected.id}/messages`, { body: reply.trim() });
      setMessages(items => [...items, data]); setReply(""); await refresh(); toast.success("SMS envoyé.");
    } catch (err) { toast.error(err.response?.data?.message || "Envoi impossible."); }
    finally { setBusy(false); }
  }

  async function toggleStatus() {
    if (!selected) return;
    const status = selected.status === "open" ? "closed" : "open";
    try {
      await api.patch(`/sms/conversations/${selected.id}/status`, { status });
      setConversations(items => items.map(item => item.id === selected.id ? { ...item, status } : item));
    } catch { toast.error("Mise à jour impossible."); }
  }

  if (loading) return <section className="card"><p role="status">Chargement des SMS…</p></section>;
  return <div className="space-y-5">
    <header className="page-heading flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="font-heading text-2xl font-semibold text-slate-900">Messages SMS</h1>
        <p className="text-sm text-slate-500">Répondez aux clients qui écrivent à votre numéro canadien.</p></div>
      <button className="btn-secondary gap-2" type="button" onClick={() => refresh().catch(() => setError("Actualisation impossible."))}>
        <RefreshCcw size={16} aria-hidden="true" /> Actualiser</button>
    </header>
    {error && <section className="card border-red-200 text-sm text-red-700" role="alert">{error}</section>}
    <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      <section className="card p-0" aria-label="Conversations SMS">
        <div className="border-b border-slate-200 px-5 py-4"><h2 className="flex items-center gap-2 font-heading text-lg font-semibold"><Inbox size={19} aria-hidden="true" /> Conversations</h2>
          <p className="mt-1 text-xs text-slate-500">{conversations.length} conversation{conversations.length > 1 ? "s" : ""}</p></div>
        <div className="max-h-[540px] overflow-y-auto p-2">
          {conversations.length === 0 ? <p className="px-4 py-10 text-center text-sm text-slate-500">Aucun SMS reçu. Un client peut vous écrire au numéro connecté pour commencer.</p>
            : conversations.map(item => <button key={item.id} type="button" onClick={() => setSelectedId(item.id)}
              aria-current={selectedId === item.id ? "true" : undefined}
              className={`mb-1 w-full rounded-lg border px-3 py-3 text-left transition ${selectedId === item.id ? "border-brand-300 bg-brand-50" : "border-transparent hover:bg-slate-50"}`}>
              <span className="flex items-center justify-between gap-2"><strong className="truncate text-sm">{item.contactName || item.contactPhone}</strong>
                {item.unreadCount > 0 && <span className="text-xs font-semibold text-brand-700">{item.unreadCount} nouveau{item.unreadCount > 1 ? "x" : ""}</span>}</span>
              <span className="mt-1 block truncate text-xs text-slate-500">{item.lastMessageBody || "Message reçu"}</span>
              <span className="mt-2 block text-xs text-slate-400">{formatDate(item.lastMessageAt)}</span>
            </button>)}
        </div>
      </section>
      <section className="card flex min-h-[520px] flex-col overflow-hidden p-0" aria-label="Fil SMS">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0"><h2 className="flex items-center gap-2 truncate font-heading text-lg font-semibold"><Phone size={18} aria-hidden="true" /> {selected?.contactName || selected?.contactPhone || "Sélectionnez une conversation"}</h2>
            {selected && <p className="mt-1 text-xs text-slate-500">{selected.contactPhone}</p>}</div>
          {selected && canWrite && <button className="btn-secondary gap-2" type="button" onClick={toggleStatus}><Check size={15} aria-hidden="true" /> {selected.status === "open" ? "Clore" : "Rouvrir"}</button>}
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-5">
          {messages.length === 0 ? <p className="py-16 text-center text-sm text-slate-500">{selected ? "Aucun message dans cette conversation." : "Vos échanges apparaîtront ici."}</p>
            : messages.map(message => <div key={message.id} className={`flex ${message.direction === "outbound" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-lg px-4 py-3 text-sm sm:max-w-[75%] ${message.direction === "outbound" ? "bg-brand-600 text-white" : "border border-slate-200 bg-white text-slate-800"}`}>
                <p className="whitespace-pre-wrap break-words">{message.body}</p>
                <p className={`mt-2 text-right text-xs ${message.direction === "outbound" ? "text-blue-100" : "text-slate-400"}`}>{new Date(message.createdAt).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" })} · {messageStatuses[message.status] || message.status}</p>
              </div></div>)}
        </div>
        <form onSubmit={send} className="border-t border-slate-200 bg-white p-4">
          <label className="field-label" htmlFor="sms-reply">Réponse au client</label>
          <div className="flex flex-col gap-3 sm:flex-row"><textarea id="sms-reply" className="field-textarea flex-1" rows={2} maxLength={1600}
            value={reply} onChange={event => setReply(event.target.value)} disabled={!selected || !connected || !canWrite || busy}
            placeholder={connected ? "Écrivez votre réponse…" : "Connectez votre numéro SMS pour répondre."} />
            <button className="btn-primary gap-2 self-end" type="submit" disabled={!selected || !connected || !canWrite || !reply.trim() || busy}><Send size={16} aria-hidden="true" /> Envoyer</button></div>
        </form>
      </section>
    </div>
    <details className="card group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-heading text-lg font-semibold"><span className="flex items-center gap-2"><Settings2 size={19} aria-hidden="true" /> Connexion du numéro SMS</span><ChevronDown size={18} className="transition group-open:rotate-180" aria-hidden="true" /></summary>
      <p className="mt-3 text-sm text-slate-600">{connected ? "Canal SMS connecté. Faites envoyer un SMS au numéro ci-dessous pour ouvrir une conversation." : "Configurez Twilio sur le serveur et connectez un numéro canadien compatible SMS."}</p>
      <div className="mt-5 grid gap-6 lg:grid-cols-2"><div>
        <h3 className="flex items-center gap-2 font-semibold"><MessageSquare size={17} aria-hidden="true" /> Mise en service</h3>
        <ol className="mt-3 list-inside list-decimal space-y-2 text-sm text-slate-600">
          <li>Ajoutez le SID et le jeton Twilio dans la configuration du serveur.</li><li>Choisissez dans Twilio un numéro canadien compatible SMS.</li><li>Copiez cette URL dans le webhook des messages entrants de ce numéro.</li><li>Enregistrez et activez le numéro, puis envoyez-lui un SMS de test.</li>
        </ol><div className="mt-4 flex gap-2"><input className="field-input" aria-label="URL du webhook SMS" readOnly value={settings.webhookUrl} />
          <button className="btn-secondary px-3" type="button" aria-label="Copier l’URL du webhook" onClick={() => navigator.clipboard.writeText(settings.webhookUrl).then(() => toast.success("URL copiée.")).catch(() => toast.error("Copie impossible."))}><Copy size={16} /></button></div>
        <p className="mt-2 text-xs text-slate-500">Les clés Twilio restent sur le serveur et ne se saisissent pas ici.</p>
      </div><form className="space-y-4" onSubmit={save}><div><label className="field-label" htmlFor="sms-phone">Votre numéro SMS canadien</label>
        <input id="sms-phone" className="field-input" inputMode="tel" placeholder="+15145550123" value={settings.displayPhoneNumber}
          onChange={event => setSettings(previous => ({ ...previous, displayPhoneNumber: event.target.value }))} disabled={!isAdmin} /></div>
        <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={settings.isActive} onChange={event => setSettings(previous => ({ ...previous, isActive: event.target.checked }))} disabled={!isAdmin || (!settings.providerReady && !settings.isActive)} /> Activer la réception des SMS</label>
        <p className="text-xs text-slate-500">{settings.providerReady ? "Identifiants Twilio présents sur le serveur." : "Identifiants Twilio à ajouter sur le serveur."}</p>
        {isAdmin && <button className="btn-primary" type="submit" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</button>}
      </form></div>
    </details>
  </div>;
}
