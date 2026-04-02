import { useState, useCallback } from "react";

const STORAGE_KEY = "redgpt_guest_msg_count";
const FREE_LIMIT = 5;

export function useGuestMessageCount() {
  const [count, setCount] = useState<number>(() => {
    try {
      return parseInt(localStorage.getItem(STORAGE_KEY) || "0", 10);
    } catch {
      return 0;
    }
  });

  const increment = useCallback(() => {
    setCount((prev) => {
      const next = prev + 1;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setCount(0);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }, []);

  const hasReachedLimit = count >= FREE_LIMIT;
  const remaining = Math.max(FREE_LIMIT - count, 0);

  return { count, increment, reset, hasReachedLimit, remaining, freeLimit: FREE_LIMIT };
}
