import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { getJwtSecret } from "./jwtSecret.js";

export function createAuthToken(user, { mfaVerified = false, sessionId = randomUUID() } = {}) {
  return jwt.sign(
    {
      userId: user.id,
      agencyId: user.agency_id,
      role: user.role,
      email: user.email,
      purpose: "access",
      mfaVerified,
      mfaVersion: user.mfa_version,
      jti: sessionId
    },
    getJwtSecret(),
    {
      expiresIn: "12h"
    }
  );
}
