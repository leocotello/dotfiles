"use client";

import { catchError, type ErrorInfo } from "next/error";

import { ErrorState } from "@/components/ui";

function SectionError(props: { what: string; children?: React.ReactNode }, { retry }: ErrorInfo) {
  return (
    <ErrorState
      framed
      size="sm"
      title={`We could not load ${props.what}`}
      body="The rest of the page is fine. Try this part again."
      onRetry={() => retry()}
    />
  );
}

/**
 * Keeps a failing home section from taking the page down: the section shows an inline error with
 * "Try again" (re-renders the route in a transition) while every other section stays.
 */
export const SectionBoundary = catchError(SectionError);
