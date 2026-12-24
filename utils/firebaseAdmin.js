import crypto from "crypto";
import axios from "axios";

let cachedAccessToken = null;
let tokenExpiresAt = 0;

const base64UrlEncode = (input) => {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(JSON.stringify(input));
  return buf.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
};

/**
 * Generates a Google OAuth2 access token for FCM v1 HTTP API using
 * built-in Node crypto (no heavy firebase-admin package needed on Vercel).
 */
export const getFcmAccessToken = async () => {
  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && now < tokenExpiresAt - 120) {
    return cachedAccessToken;
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!clientEmail || !privateKey) {
    console.warn("[FCM]: Firebase service account credentials missing in environment.");
    return null;
  }

  const header = { alg: "RS256", typ: "JWT" };
  const payload = {
    iss: clientEmail,
    sub: clientEmail,
    aud: "https://oauth2.googleapis.com/token",
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    iat: now,
    exp: now + 3600,
  };

  const unsignedJwt = `${base64UrlEncode(header)}.${base64UrlEncode(payload)}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsignedJwt);
  signer.end();
  const signature = signer.sign(privateKey);
  const signedJwt = `${unsignedJwt}.${base64UrlEncode(signature)}`;

  const res = await axios.post(
    "https://oauth2.googleapis.com/token",
    new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: signedJwt,
    }).toString(),
    {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 8000,
    }
  );

  cachedAccessToken = res.data.access_token;
  tokenExpiresAt = now + (Number(res.data.expires_in) || 3600);
  return cachedAccessToken;
};

export const sendCustomerPushNotification = async (token, order) => {
  if (!token || !order?.orderStatus) return false;

  const isOutForDelivery = order.orderStatus === "Out for Delivery";
  const isReadyForPickup = order.orderStatus === "Ready for Pickup";
  if (!isOutForDelivery && !isReadyForPickup) return false;

  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) {
    console.warn("[FCM]: FIREBASE_PROJECT_ID missing in environment.");
    return false;
  }

  const title = isOutForDelivery
    ? "Il tuo ordine Azzipizza è in consegna!"
    : "Il tuo ordine Azzipizza è pronto per il ritiro!";

  const body = isOutForDelivery
    ? "La tua pizza calda e fresca sta arrivando da te."
    : "Puoi ritirare il tuo ordine in Via Frassinago 16b, Bologna.";

  const clientUrl = (process.env.CLIENT_URL || "https://www.azzipizza.it").replace(/\/+$/, "");

  try {
    const accessToken = await getFcmAccessToken();
    if (!accessToken) return false;

    await axios.post(
      `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
      {
        message: {
          token,
          notification: {
            title,
            body,
          },
          webpush: {
            notification: {
              title,
              body,
              icon: `${clientUrl}/favicon/android-chrome-192x192.png`,
              badge: `${clientUrl}/favicon/favicon-32x32.png`,
              tag: `azzipizza-order-${order._id}-${order.orderStatus}`,
            },
            fcm_options: {
              link: `${clientUrl}/my-orders`,
            },
          },
          data: {
            orderId: String(order._id),
            orderStatus: String(order.orderStatus),
            url: "/my-orders",
          },
        },
      },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        timeout: 8000,
      }
    );

    return true;
  } catch (error) {
    console.error("[FCM]: Error sending customer push:", error?.response?.data || error.message);
    return false;
  }
};
