import { useEffect, useState } from "react";
import type { UpdateState } from "../../../api/updateState";

export function useUpdater() {
  const [state, setState] = useState<UpdateState>({ phase: "idle" });
  useEffect(() => {
    if (!window.autoUpdater) return;
    let snapshotPending = true;
    const unsubscribe = window.autoUpdater.onState(next => {
      snapshotPending = false;
      setState(next);
    });
    window.autoUpdater.getState().then(snapshot => {
      if (snapshotPending) setState(snapshot);
    }).catch(() => {
      if (snapshotPending) setState({ phase: "error" });
    });
    return () => {
      snapshotPending = false;
      unsubscribe();
    };
  }, []);

  const run = async (operation: () => Promise<boolean | void>) => {
    try {
      if (await operation() === false) setState({ phase: "error" });
    } catch {
      setState({ phase: "error" });
    }
  };
  return { state, run };
}
