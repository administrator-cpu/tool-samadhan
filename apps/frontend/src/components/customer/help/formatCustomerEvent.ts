export interface CustomerChatEventInput {
  event_type: string;
  message: string | null;
  actor_user_id?: string | null;
  actor_name: string | null;
  metadata?: {
    oldStatus?: string;
    newStatus?: string;
    old_status?: string;
    new_status?: string;
    status?: string;
    autoClosed?: boolean;
    source?: string;
    [key: string]: unknown;
  };
  translations?: Record<string, string>;
}

export type CustomerEventKind = "customer" | "milestone" | "ai" | "agent";

const MILESTONE_TYPES = new Set([
  "STATUS_CHANGED",
  "TICKET_ASSIGNED",
  "TICKET_RCA_UPDATED",
]);

const AUTOMATED_MESSAGE_PATTERNS = [
  /^to expedite and prioritize the restoration of your services/i,
  /^we are currently coordinating with our network tier 2 team/i,
];

function cleanAgentName(raw: string | undefined | null): string | null {
  const name = (raw || "").trim().replace(/[.]+$/, "");
  if (!name || name.toLowerCase() === "agent" || name.toLowerCase() === "support") {
    return null;
  }
  return name;
}

export function classifyCustomerEvent(ev: CustomerChatEventInput): CustomerEventKind {
  const type = (ev.event_type || "").toUpperCase();
  if (type === "TICKET_CREATED" || type === "USER_REPLY") {
    return "customer";
  }
  if (MILESTONE_TYPES.has(type)) {
    return "milestone";
  }
  if (
    type === "AUTOMATED_UPDATE" ||
    ev.metadata?.source === "AUTOMATION_WORKER" ||
    (!ev.actor_user_id && !ev.actor_name)
  ) {
    return "ai";
  }
  return "agent";
}

function formatAssignmentText(rawMsg: string, lang: "en" | "hi"): string | null {
  const reassignMatch = rawMsg.match(/^ticket\s+reassigned\s+to\s+(.+)$/i);
  if (reassignMatch) {
    const name = cleanAgentName(reassignMatch[1]);
    if (lang === "hi") {
      return name
        ? `अब ${name} आपके अनुरोध को संभाल रहे हैं`
        : "अब दूसरे सपोर्ट इंजीनियर आपके अनुरोध को संभाल रहे हैं";
    }
    return name
      ? `${name} is now handling your request`
      : "Another support engineer is now handling your request";
  }

  const assignMatch = rawMsg.match(/^ticket\s+assign(?:ed)?\s+to\s+(.+)$/i);
  if (assignMatch) {
    const name = cleanAgentName(assignMatch[1]);
    if (lang === "hi") {
      return name
        ? `${name} को आपके अनुरोध के लिए नियुक्त किया गया है`
        : "एक सपोर्ट इंजीनियर को आपके अनुरोध के लिए नियुक्त किया गया है";
    }
    return name
      ? `${name} has been assigned to your request`
      : "A support engineer has been assigned to your request";
  }

  return null;
}

export function formatMilestoneText(
  ev: CustomerChatEventInput,
  lang: "en" | "hi" = "en"
): string {
  const type = (ev.event_type || "").toUpperCase();
  const rawMsg = (ev.message || "").trim();

  if (type === "TICKET_ASSIGNED") {
    const assigned = formatAssignmentText(rawMsg, lang);
    if (assigned) return assigned;
    return lang === "hi"
      ? "एक सपोर्ट इंजीनियर को आपके अनुरोध के लिए नियुक्त किया गया है"
      : "A support engineer has been assigned to your request";
  }

  if (type === "TICKET_RCA_UPDATED") {
    return lang === "hi" ? "समाधान का विवरण जोड़ा गया" : "Resolution summary added";
  }

  // STATUS_CHANGED handling
  const statusRegexMatch = rawMsg.match(
    /^status\s+updated\s+from\s+([A-Z_]+)\s+to\s+([A-Z_]+)$/i
  );
  const oldStatus = String(
    ev.metadata?.oldStatus ?? ev.metadata?.old_status ?? statusRegexMatch?.[1] ?? ""
  ).toUpperCase();
  const newStatus = String(
    ev.metadata?.newStatus ??
      ev.metadata?.new_status ??
      ev.metadata?.status ??
      statusRegexMatch?.[2] ??
      ""
  ).toUpperCase();

  // 1. Reopen (neutral & consistent whether reopened by customer or agent)
  const isReopen =
    newStatus === "REOPENED" ||
    (oldStatus === "RESOLVED" && newStatus === "OPEN") ||
    /^ticket\s+reopened/i.test(rawMsg);

  if (isReopen) {
    let reason = "";
    if (!statusRegexMatch && rawMsg) {
      reason = rawMsg
        .replace(/^ticket\s+reopened(?:\s*reason)?\s*[:\-–]?\s*/i, "")
        .trim();
    }
    if (lang === "hi") {
      const cleanedHi =
        reason && ev.translations?.hi && !/^ticket\s+reopened/i.test(ev.translations.hi)
          ? ev.translations.hi
              .replace(/^टिकट\s+(?:पुनः|फिर\s+से)\s+खोला\s+गया(?:\s*(?:कारण)?)?\s*[:\-–]?\s*/i, "")
              .trim()
          : "";
      const hiReason = cleanedHi || reason;
      return hiReason ? `अनुरोध फिर से खोला गया · ${hiReason}` : "अनुरोध फिर से खोला गया";
    }
    return reason ? `Request reopened · ${reason}` : "Request reopened";
  }

  // 2. Auto-closed after 24h
  if (/automatically\s+closed\s+after\s+24\s+hours/i.test(rawMsg) || (ev.metadata?.autoClosed && newStatus === "CLOSED")) {
    return lang === "hi"
      ? "24 घंटे बाद अनुरोध अपने आप बंद हो गया"
      : "Request closed automatically after 24 hours";
  }

  // 3. Auto-closed after late RCA
  if (/late\s+rca/i.test(rawMsg)) {
    return lang === "hi"
      ? "यह अनुरोध बंद कर दिया गया है"
      : "This request has been closed";
  }

  // 4. Standard status transitions
  switch (newStatus) {
    case "IN_PROGRESS":
      return lang === "hi"
        ? "हमारी सपोर्ट टीम आपके अनुरोध पर काम कर रही है"
        : "Our support team is working on your request";
    case "RESOLVED":
      return lang === "hi"
        ? "आपकी समस्या का समाधान हो गया है"
        : "Your issue has been resolved";
    case "CLOSED":
      return lang === "hi"
        ? "यह अनुरोध बंद कर दिया गया है"
        : "This request has been closed";
    case "ESCALATED":
      return lang === "hi"
        ? "तेज़ मदद के लिए हमारी सीनियर टीम को भेजा गया है"
        : "Sent to our senior team for faster help";
    case "OPEN":
      return lang === "hi" ? "मदद अनुरोध खोला गया" : "Help request opened";
    default:
      if (lang === "hi" && ev.translations?.hi) {
        return ev.translations.hi;
      }
      return rawMsg || (lang === "hi" ? "स्थिति अपडेट हुई" : "Status updated");
  }
}

export interface FormattedTicketPreview {
  senderLabel: string | null;
  text: string;
  quoted: boolean;
}

/**
 * Formats a ticket list preview line cleanly so raw assignment/status logs
 * aren't shown in quotes as if the engineer typed them, and automated updates
 * are credited to Samadhan AI instead of the engineer.
 */
export function formatTicketPreviewText(
  lastText: string | null | undefined,
  assignedName: string | null | undefined
): FormattedTicketPreview | null {
  const raw = (lastText || "").trim();
  if (!raw) return null;

  // Assignment logs
  const assigned = formatAssignmentText(raw, "en");
  if (assigned) {
    return { senderLabel: null, text: assigned, quoted: false };
  }

  // Raw status / reopen / RCA logs
  if (
    /^status\s+updated\s+from\s+/i.test(raw) ||
    /^ticket\s+reopened/i.test(raw) ||
    /^ticket\s+automatically\s+closed/i.test(raw)
  ) {
    return {
      senderLabel: null,
      text: formatMilestoneText({ event_type: "STATUS_CHANGED", message: raw, actor_name: null }, "en"),
      quoted: false,
    };
  }

  if (/^root\s+cause\s+analysis\s+submitted$/i.test(raw)) {
    return { senderLabel: null, text: "Resolution summary added", quoted: false };
  }

  // Verbatim Samadhan AI automated updates (kept word-for-word, attributed to Samadhan AI)
  if (AUTOMATED_MESSAGE_PATTERNS.some((re) => re.test(raw))) {
    return { senderLabel: "Samadhan AI", text: raw, quoted: false };
  }

  if (assignedName) {
    return { senderLabel: `Engineer ${assignedName}`, text: raw, quoted: true };
  }
  return { senderLabel: null, text: raw, quoted: false };
}
