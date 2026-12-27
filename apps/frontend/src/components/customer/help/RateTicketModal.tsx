"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { getRatingLabel, StarRating } from "@/components/customer/ui/StarRating";

interface RateTicketModalProps {
  isOpen: boolean;
  ticketNo: string;
  subject: string;
  initialRating?: number;
  initialFeedback?: string;
  onClose: () => void;
  onSubmit: (rating: number, feedback: string) => Promise<boolean>;
}

export function RateTicketModal({
  isOpen,
  ticketNo,
  subject,
  initialRating = 0,
  initialFeedback = "",
  onClose,
  onSubmit,
}: RateTicketModalProps) {
  const [rating, setRating] = useState(initialRating);
  const [feedback, setFeedback] = useState(initialFeedback);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setRating(initialRating || 0);
      setFeedback(initialFeedback || "");
      setSubmitting(false);
    }
  }, [isOpen, initialRating, initialFeedback]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1) return;
    setSubmitting(true);
    const ok = await onSubmit(rating, feedback);
    setSubmitting(false);
    if (ok) onClose();
  };

  return (
    <div
      className="customer-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="customer-modal-panel w-full max-w-md rounded-[24px] border border-zinc-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-extrabold text-zinc-900">Rate Your Support Experience</h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              #{ticketNo} · {subject}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="flex flex-col items-center rounded-xl bg-zinc-50 py-4">
            <StarRating value={rating} onChange={setRating} size={32} />
            <span className="mt-2 text-xs font-semibold text-zinc-700">
              {rating > 0 ? `${getRatingLabel(rating)} (${rating} / 5)` : "Tap a star to rate"}
            </span>
          </div>

          <div>
            <label htmlFor="rate-feedback" className="block text-xs font-semibold text-zinc-700">
              Write a short review (optional)
            </label>
            <textarea
              id="rate-feedback"
              rows={3}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Tell us how the technician helped you..."
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#E1006A] focus:outline-none focus:ring-2 focus:ring-[#FBCFE8]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-zinc-200 px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={rating < 1 || submitting}
              className="btn-fab5-primary rounded-full px-5 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Submitting..." : "Submit Feedback"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
