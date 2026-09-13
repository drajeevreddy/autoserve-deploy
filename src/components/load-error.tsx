"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * What a panel shows when its data request failed.
 *
 * Pages used to do `.catch(() => setLoading(false))`, which leaves the list
 * empty, so a failed request rendered exactly like "this clinic has no data":
 * the Reminders page announced "No appointments today" while two appointments
 * existed. Say the load failed, and offer the retry that fixes it.
 */
export function LoadError({
  title = "Could not load this data",
  detail,
  onRetry,
}: {
  title?: string;
  detail?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <AlertTriangle className="h-10 w-10 text-error/60 mb-3" />
      <p className="text-sm font-medium text-primary">{title}</p>
      <p className="mt-1 max-w-md text-xs text-secondary">
        {detail ?? "The request failed, so this panel is empty — that is not the same as no data."}
      </p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5 mr-1" /> Retry
        </Button>
      )}
    </div>
  );
}
