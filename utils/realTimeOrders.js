import axios from "axios";
import Order from "../models/OrderModel.js";

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_KEY || "";
const REALTIME_TOPIC = "orders-realtime";

/**
 * Sends a stateless broadcast event via Supabase Realtime HTTP API
 * so serverless deployments (e.g. Vercel) can push real-time updates.
 */
const broadcastOrderEvent = async (event, payload) => {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.warn("[Realtime]: SUPABASE_URL or SUPABASE_SECRET_KEY is not configured.");
    return;
  }

  try {
    await axios.post(
      `${SUPABASE_URL}/realtime/v1/api/broadcast`,
      {
        messages: [
          {
            topic: REALTIME_TOPIC,
            event,
            payload,
          },
        ],
      },
      {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          "Content-Type": "application/json",
        },
        timeout: 5000,
      }
    );
  } catch (error) {
    console.error(`[Realtime]: Failed to broadcast ${event}:`, error?.response?.data || error.message);
  }
};

export const sendNewOrder = async (orderId) => {
  try {
    const newOrder = await Order.findById(orderId)
      .populate("items.menuItem", "name price category")
      .lean();
    if (!newOrder) return;
    await broadcastOrderEvent("order:new", newOrder);
  } catch (error) {
    console.error("Error fetching new order:", error);
  }
};

export const sendUpdatedOrder = async (orderId) => {
  try {
    const updatedOrder = await Order.findById(orderId)
      .populate("items.menuItem", "name price category")
      .lean();

    if (!updatedOrder) {
      console.warn(`Order with ID ${orderId} not found for update emit.`);
      return;
    }
    await broadcastOrderEvent("order:update", updatedOrder);
  } catch (error) {
    console.error("Error emitting updated order:", error);
  }
};

export const sendDeletedOrderId = async (orderId) => {
  try {
    await broadcastOrderEvent("order:delete", orderId);
  } catch (error) {
    console.error("Error emitting deleted order ID:", error);
  }
};
