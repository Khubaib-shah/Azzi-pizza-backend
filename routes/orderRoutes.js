import express from "express";
const router = express.Router();
import {
  createOrder,
  getAllOrders,
  getOrderById,
  updateOrderStatus,
  deleteOrder,
  saveOrderFcmToken,
} from "../controllers/orderController.js";

router.route("/").get(getAllOrders).post(createOrder);
router.post("/:id/fcm-token", saveOrderFcmToken);

router
  .route("/:id")
  .put(updateOrderStatus)
  .get(getOrderById)
  .delete(deleteOrder);

export default router;
