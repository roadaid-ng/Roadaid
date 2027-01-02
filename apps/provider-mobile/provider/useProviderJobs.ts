import { useEffect, useRef, useState } from "react";
import { connectRealtime, request } from "../api/client";
import { jobEndedMessage, normalizeJob, normalizeOffers } from "./helpers";
import type { Act, Job, Offer, ProviderJobHistory } from "./types";

/**
 * Offers and the provider's single current job (one active job per provider), kept fresh by polling
 * and realtime, plus the offer and job actions.
 */
/** How long the "job cancelled" or "job finished" note stays on the provider screen. */
const JOB_NOTICE_MS = 15_000;

export function useProviderJobs({ token, approved, act, setError, onCashCollected }: {
  token?: string;
  approved: boolean;
  act: Act;
  setError: (message: string) => void;
  onCashCollected: () => Promise<void>;
}) {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [jobNotice, setJobNotice] = useState("");
  const [pickupPin, setPickupPin] = useState("");
  const lastJobRef = useRef<Job | null>(null);
  // The "job cancelled / finished" note is for the moment it happens: clear it after a short while.
  useEffect(() => {
    if (!jobNotice) return;
    const timer = setTimeout(() => setJobNotice(""), JOB_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [jobNotice]);
  useEffect(() => {
    if (!token || !approved)
      return;
    const refresh = () =>
      Promise.all([
        request<Offer[]>("/provider/offers", {}, token),
        request<unknown>("/provider/jobs/current", {}, token),
      ])
        .then(([nextOffers, nextJob]) => {
          setOffers(normalizeOffers(nextOffers));
          setJob(normalizeJob(nextJob));
          setLoaded(true);
        })
        .catch(() => undefined);
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [token, approved]);
  useEffect(() => {
    const previous = lastJobRef.current;
    lastJobRef.current = job;
    if (job) { setJobNotice(""); return; }
    if (!previous || !token) return;
    // The job left this provider: explain why instead of letting it silently vanish mid-drive.
    void request<ProviderJobHistory[]>("/provider/jobs", {}, token)
      .then((jobs) => {
        const ended = jobs.find((item) => item.id === previous.id);
        if (ended) setJobNotice(jobEndedMessage(ended));
      })
      .catch(() => undefined);
  }, [job?.id, token]);
  useEffect(() => {
    if (!token || !approved) return;
    const socket = connectRealtime(token);
    const refresh = () => Promise.all([request<Offer[]>("/provider/offers", {}, token), request<unknown>("/provider/jobs/current", {}, token)]).then(([nextOffers, nextJob]) => { setOffers(normalizeOffers(nextOffers)); setJob(normalizeJob(nextJob)); }).catch(() => undefined);
    socket.on("offer.new", refresh);
    socket.on("offer.expired", refresh);
    socket.on("offer.cancelled", refresh);
    socket.on("request.updated", refresh);
    socket.on("job.cancelled", refresh);
    return () => { socket.disconnect(); };
  }, [token, approved]);

  async function respondToOffer(id: string, accept: boolean) {
    if (!token) return;
    await act(async () => {
      try {
        await request(
          `/provider/offers/${id}/${accept ? "accept" : "decline"}`,
          {
            method: "POST",
            body: accept
              ? undefined
              : JSON.stringify({ reason: "Not available for this job" }),
          },
          token,
        );
      } finally {
        const [nextOffers, nextJob] = await Promise.all([
          request<Offer[]>("/provider/offers", {}, token),
          request<unknown>("/provider/jobs/current", {}, token),
        ]);
        setOffers(normalizeOffers(nextOffers));
        setJob(normalizeJob(nextJob));
      }
    });
  }
  async function progressJob(status: string) {
    if (!token || !job) return;
    if (status === "ARRIVED" && !/^\d{4}$/.test(pickupPin)) return setError("Enter the customer’s 4-digit pickup PIN before marking arrival.");
    await act(async () => {
      const updated = normalizeJob(await request<unknown>(
        `/provider/jobs/${job.id}/status`,
        { method: "POST", body: JSON.stringify({ status, pickupPin: status === "ARRIVED" ? pickupPin : undefined }) },
        token,
      ));
      setJob((current) => updated && current ? {
        ...current,
        ...updated,
        pickupAddress: updated.pickupAddress || current.pickupAddress,
        pickupLat: updated.pickupLat ?? current.pickupLat,
        pickupLng: updated.pickupLng ?? current.pickupLng,
        customer: updated.customer ?? current.customer,
        beneficiaryName: updated.beneficiaryName ?? current.beneficiaryName,
        beneficiaryPhone: updated.beneficiaryPhone ?? current.beneficiaryPhone,
      } : updated ?? current);
      if (status === "ARRIVED") setPickupPin("");
    });
  }
  async function collectCash() {
    if (!token || !job) return;
    await act(async () => {
      await request("/payments/cash/collect", { method: "POST", body: JSON.stringify({ requestId: job.id }) }, token);
      setJob(normalizeJob(await request<unknown>("/provider/jobs/current", {}, token)));
      await onCashCollected();
    });
  }
  async function cancelJob() {
    if (!token || !job) return;
    await act(async () => {
      await request(
        `/provider/jobs/${job.id}/cancel`,
        {
          method: "POST",
          body: JSON.stringify({
            reason: "Responder unable to continue safely",
          }),
        },
        token,
      );
      setJob(null);
    });
  }
  /** Forget everything tied to the signed-out account. */
  function reset() {
    setLoaded(false);
    setOffers([]);
    setJob(null);
    lastJobRef.current = null;
    setJobNotice("");
    setPickupPin("");
  }

  return { loaded, offers, job, jobNotice, setJobNotice, pickupPin, setPickupPin, respondToOffer, progressJob, collectCash, cancelJob, reset };
}
