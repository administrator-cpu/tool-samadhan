"use client";

import { useState } from "react";

interface StarRatingProps {
  value: number;
  onChange?: (rating: number) => void;
  size?: number;
  readOnly?: boolean;
}

const LABELS = ["", "Poor", "Fair", "Good", "Very Good", "Excellent"];

export function StarRating({ value, onChange, size = 20, readOnly = false }: StarRatingProps) {
  const [hovered, setHovered] = useState<number>(0);
  const display = hovered || value;

  return (
    <div className="inline-flex items-center gap-1" role={readOnly ? "img" : "radiogroup"} aria-label={`Rated ${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= display;
        const svg = (
          <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill={filled ? "#F59E0B" : "#E4E4E7"}
            stroke={filled ? "#D97706" : "#D4D4D8"}
            strokeWidth="1.2"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 2.25l2.92 5.91 6.53.95-4.72 4.6 1.11 6.5L12 17.14l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.25z" />
          </svg>
        );

        if (readOnly || !onChange) {
          return (
            <span key={star} className="inline-flex shrink-0">
              {svg}
            </span>
          );
        }

        return (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            onMouseEnter={() => setHovered(star)}
            onMouseLeave={() => setHovered(0)}
            aria-label={`Rate ${star} stars (${LABELS[star]})`}
            className="inline-flex shrink-0 rounded-sm p-0.5 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-pointer"
          >
            {svg}
          </button>
        );
      })}
    </div>
  );
}

export function getRatingLabel(rating: number): string {
  return LABELS[rating] || "";
}
