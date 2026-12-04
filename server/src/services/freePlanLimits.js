export async function assertClientCapacity(client, agencyId, planTier) {
  if (planTier !== "free") return;
  await client.query("SELECT pg_advisory_xact_lock(19472026, $1)", [agencyId]);
  const count = await client.query("SELECT COUNT(*)::integer AS total FROM clients WHERE agency_id = $1", [agencyId]);
  if (count.rows[0].total >= 50) {
    const error = new Error("Le plan Gratuit est limité à 50 clients. Choisissez Pro ou Premium pour en ajouter.");
    error.status = 403;
    throw error;
  }
}
