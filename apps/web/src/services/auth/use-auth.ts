import { useSyncExternalStore } from "react";
import { authService } from ".";

export function useAuth() {
  return useSyncExternalStore(
    (onStoreChange) => authService.observe({ onChange: () => onStoreChange() }),
    () => authService.getSnapshot(),
    () => authService.getServerSnapshot(),
  );
}
