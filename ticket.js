// /api/intercom/ticket.js

export default async function handler(req, res) {
  const origin = req.headers.origin || "*";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST")
    return res.status(405).json({ error: "Method not allowed" });

  const INTERCOM_ACCESS_TOKEN = process.env.INTERCOM_ACCESS_TOKEN;
  const INTERCOM_VERSION = process.env.INTERCOM_VERSION || "2.13";

  if (!INTERCOM_ACCESS_TOKEN) {
    return res.status(500).json({
      error: "Missing INTERCOM_ACCESS_TOKEN env",
    });
  }

  try {
    const body =
      typeof req.body === "string" ? JSON.parse(req.body) : req.body;

    const email = (body?.email || "").trim();
    const storeUrl = (body?.store_url || "").trim();
    const collaboratorCode = (body?.collaborator_code || "").trim();
    const theme = (body?.theme || "").trim();
    const mediaLink = (body?.media_link || "").trim();
    const message = (body?.message || "").trim();

    if (!email)
      return res.status(400).json({ error: "Missing email" });
    if (!storeUrl)
      return res.status(400).json({ error: "Missing store_url" });
    if (!message)
      return res.status(400).json({ error: "Missing message" });

    /* =========================
       1️⃣ UPSERT CONTACT
    ========================== */

    const upsertPayload = {
      role: "lead",
      email,
      custom_attributes: {
        "store-url": storeUrl,
      },
    };

    const contactResp = await fetch("https://api.intercom.io/contacts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${INTERCOM_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
        "Intercom-Version": INTERCOM_VERSION,
      },
      body: JSON.stringify(upsertPayload),
    });

    const contactData = await contactResp.json();

    if (!contactResp.ok) {
      return res.status(contactResp.status).json({
        error: "Failed to upsert contact",
        details: contactData,
      });
    }

    const contactId = contactData?.id;
    if (!contactId) {
      return res.status(500).json({
        error: "Missing contact id",
        details: contactData,
      });
    }

    /* =========================
       2️⃣ CREATE EMAIL CONVERSATION
    ========================== */

    const conversationPayload = {
      message_type: "email",
      subject: theme
        ? `Support request - ${theme}`
        : "Support request",
      body: `
<p>You received a new message from your online store's contact form.</p>
<hr>
<p><strong>Email:</strong><br>${email}</p>
<p><strong>Store URL:</strong><br>${storeUrl}</p>
<p><strong>Theme:</strong><br>${theme || "-"}</p>
<p><strong>Collaborator Code:</strong><br>${collaboratorCode || "-"}</p>
<p><strong>Message:</strong><br>${message}</p>
<p><strong>Video/Screenshot link:</strong><br>${mediaLink || "-"}</p>
`,
      from: {
        type: "contact",
        id: contactId,
      },
    };

    const convoResp = await fetch("https://api.intercom.io/messages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${INTERCOM_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
        "Intercom-Version": INTERCOM_VERSION,
      },
      body: JSON.stringify(conversationPayload),
    });

    const convoData = await convoResp.json();

    if (!convoResp.ok) {
      return res.status(convoResp.status).json({
        error: "Failed to create email conversation",
        details: convoData,
      });
    }

    return res.status(200).json({
      ok: true,
      contact_id: contactId,
      conversation_id: convoData?.conversation_id || convoData?.id,
    });
  } catch (error) {
    return res.status(500).json({
      error: "Unexpected server error",
      message: String(error?.message || error),
    });
  }
}
