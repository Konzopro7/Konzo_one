const labels = {
  draft: "Brouillon",
  sent: "Envoyé",
  accepted: "Accepté",
  refused: "Refusé",
  pending: "En attente",
  paid: "Payée",
  ordered: "Commandé",
  received: "Réceptionné",
  cancelled: "Annulé",
  approved: "Approuvée",
  rejected: "Rejetée"
};

export default function StatusBadge({ status }) {
  const key = String(status || "").toLowerCase();
  return <span className="text-xs font-medium text-slate-700">{labels[key] || key || "-"}</span>;
}
