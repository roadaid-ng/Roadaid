import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Share } from "react-native";
import { io } from "socket.io-client";
import { API } from "../api/config";
import { showDialog } from "../Dialog";
import { statusLabel } from "./helpers";
import type { ApiRequest, ProviderPosition, RoadRequest } from "./types";

/**
 * The customer's request list kept fresh by polling and realtime, the responder's live positions,
 * online-payment confirmation, and the per-request actions (cancel, pay, rate, dispute, share).
 * `act` is the container's busy/error wrapper.
 */
export function useCustomerRequests({ token, request, connectRealtime, act, setError }: {
  token: string;
  request: ApiRequest;
  connectRealtime?: (token: string) => ReturnType<typeof io>;
  act: (fn: () => Promise<void>) => Promise<void>;
  setError: (message: string) => void;
}) {
  const [history, setHistory] = useState<RoadRequest[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [pendingPayment, setPendingPayment] = useState<{ requestId: string; reference: string }>();
  const [paymentChecking, setPaymentChecking] = useState(false);
  const [positions, setPositions] = useState<Record<string, ProviderPosition>>(
    {},
  );
  const [, setClock] = useState(0);
  const requestSocket = useRef<ReturnType<typeof io> | null>(null);
  useEffect(() => {
    if (!token) return;
    const refresh = () =>
      request<RoadRequest[]>("/requests", {}, token)
        .then(setHistory)
        .catch(() => undefined)
        .finally(() => setHistoryLoaded(true));
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [token]);
  useEffect(() => {
    if (!token) return;
    const socket = connectRealtime
      ? connectRealtime(token)
      : io(API.replace(/\/v1$/, ""), { auth: { token }, transports: ["websocket", "polling"] });
    requestSocket.current = socket;
    const refresh = () =>
      request<RoadRequest[]>("/requests", {}, token)
        .then((items) => {
          setHistory(items);
          items.forEach((item) =>
            socket.emit("join:request", { requestId: item.id }),
          );
        })
        .catch(() => undefined);
    socket.on("connect", refresh);
    socket.on("request.updated", refresh);
    socket.on("notification.new", refresh);
    socket.on("provider.location", (position: ProviderPosition) =>
      setPositions((current) => ({
        ...current,
        [position.requestId]: position,
      })),
    );
    socket.on(
      "request.eta",
      ({ requestId, etaSeconds }: { requestId: string; etaSeconds: number }) =>
        setHistory((items) =>
          items.map((item) =>
            item.id === requestId ? { ...item, etaSeconds } : item,
          ),
        ),
    );
    return () => {
      requestSocket.current = null;
      socket.disconnect();
    };
  }, [token]);
  useEffect(() => {
    const socket = requestSocket.current;
    if (!socket?.connected) return;
    history.forEach((item) => socket.emit("join:request", { requestId: item.id }));
  }, [history]);
  useEffect(() => {
    const timer = setInterval(() => setClock((value) => value + 1), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!pendingPayment) return;
    let active = true;
    const verify = async () => {
      if (AppState.currentState !== "active") return;
      setPaymentChecking(true);
      try {
        const payment = await request<{ status: string }>(`/payments/${encodeURIComponent(pendingPayment.reference)}/status`, {}, token);
        if (payment.status === "PAID" && active) {
          setHistory(await request<RoadRequest[]>("/requests", {}, token));
          setPendingPayment(undefined);
        } else if (["FAILED", "REFUNDED"].includes(payment.status) && active) {
          setPendingPayment(undefined);
          setError(payment.status === "FAILED" ? "Payment was not completed. You can try again safely." : "This payment was refunded.");
        }
      } catch { /* polling and realtime will retry without starting another charge */ }
      finally { if (active) setPaymentChecking(false); }
    };
    void verify();
    const timer = setInterval(() => void verify(), 2500);
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") void verify(); });
    return () => { active = false; clearInterval(timer); subscription.remove(); };
  }, [pendingPayment, token]);

  async function shareRequest(item: RoadRequest) {
    const statusUrl = item.shareToken ? `${API}/public/requests/${item.shareToken}` : undefined;
    await Share.share({
      title: `RoadAid ${item.code}`,
      message: [`Track my RoadAid request ${item.code}.`, `Status: ${statusLabel(item.status)}.`, item.pickupAddress, statusUrl].filter(Boolean).join("\n"),
      url: statusUrl,
    });
  }
  async function cancel(id: string) {
    showDialog("Cancel this request?", "RoadAid will stop matching or release the assigned responder.", [
      { text: "Keep request", style: "cancel" },
      { text: "Cancel request", style: "destructive", onPress: () => void act(async () => {
      await request(
        `/requests/${id}/cancel`,
        {
          method: "POST",
          body: JSON.stringify({
            reason: "Customer no longer needs assistance",
          }),
        },
        token,
      );
      setHistory(await request<RoadRequest[]>("/requests", {}, token));
      }) },
    ]);
  }
  /** Nobody accepted (ESCALATED): offer the same request to nearby responders again. */
  async function searchAgain(id: string) {
    await act(async () => {
      await request(`/requests/${id}/search-again`, { method: "POST" }, token);
      setHistory(await request<RoadRequest[]>("/requests", {}, token));
    });
  }
  async function pay(id: string) {
    await act(async () => {
      const initialized = await request<{ authorizationUrl: string; reference: string }>(
        "/payments/initialize",
        { method: "POST", body: JSON.stringify({ requestId: id }) },
        token,
      );
      setPendingPayment({ requestId: id, reference: initialized.reference });
      await Linking.openURL(initialized.authorizationUrl);
    });
  }
  async function rate(id: string, rating: number, review: string) {
    await act(async () => {
      await request(`/requests/${id}/rating`, { method: "POST", body: JSON.stringify({ rating, review }) }, token);
      setHistory(await request<RoadRequest[]>("/requests", {}, token));
    });
  }
  async function dispute(id: string, reason: string) {
    if (!reason.trim()) return setError("Describe the problem before submitting it.");
    await act(async () => {
      await request(`/requests/${id}/dispute`, { method: "POST", body: JSON.stringify({ reason }) }, token);
      setHistory(await request<RoadRequest[]>("/requests", {}, token));
    });
  }

  return { history, setHistory, historyLoaded, positions, pendingPayment, paymentChecking, shareRequest, cancel, searchAgain, pay, rate, dispute };
}
