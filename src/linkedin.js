// LinkedIn buttons for certificates. Uses LinkedIn's public "Add to profile" and "share" links,
// so no LinkedIn app, API key or login on our side is needed. The learner signs in to LinkedIn
// and confirms the form, which arrives prefilled with the course, issuer, date, check number and link.
import { esc } from "../../../shared/html.js";
import { siteUrl } from "./mail.js";

const ORG_NAME = "Zionstand Academy";

export const certUrl = (env, code) => `${siteUrl(env)}/certificates/${code}`;

// cert needs code, course_title and issued_at ("YYYY-MM-DD HH:MM:SS", UTC).
// Set LINKEDIN_ORG_ID (the number in the Zionstand LinkedIn company page admin URL) to show the logo.
export function addToProfileUrl(env, cert) {
  const d = new Date(String(cert.issued_at || "").replace(" ", "T") + "Z");
  const ok = !isNaN(d);
  const p = new URLSearchParams({ startTask: "CERTIFICATION_NAME", name: cert.course_title });
  if (env.LINKEDIN_ORG_ID) p.set("organizationId", String(env.LINKEDIN_ORG_ID));
  else p.set("organizationName", ORG_NAME);
  if (ok) { p.set("issueYear", String(d.getUTCFullYear())); p.set("issueMonth", String(d.getUTCMonth() + 1)); }
  p.set("certUrl", certUrl(env, cert.code));
  p.set("certId", cert.code);
  return `https://www.linkedin.com/profile/add?${p}`;
}

export const shareUrl = (env, code) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(certUrl(env, code))}`;

const ICON = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z"/></svg>';

// The one-click button plus a plain share link. `compact` drops the share link (for tight spots).
export function linkedinButtons(env, cert, { compact = false } = {}) {
  const add = `<a class="btn li" href="${esc(addToProfileUrl(env, cert))}" target="_blank" rel="noopener">${ICON}Add to LinkedIn profile</a>`;
  if (compact) return add;
  return `${add} <a class="btn sec" href="${esc(shareUrl(env, cert.code))}" target="_blank" rel="noopener">Share on LinkedIn</a>`;
}
