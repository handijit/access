import { isServiceError } from "@handijitcom/data";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/** What a screen shows while it loads, after it loaded, or after it failed. */
type Load<T> = {
  /** The last answer; kept on screen while a reload runs. */
  data: T | null;
  error: string | null;
  isLoading: boolean;
  /** Loads again, keeping the current data on screen meanwhile. */
  reload: () => void;
};

/**
 * The sentence for a failure: a refusal's own Turkish text (an `AccessError`, data's
 * `VERSION_CONFLICT`), else `fallback`.
 */
const messageOf = (error: unknown, fallback: string): string =>
  isServiceError(error) ? error.message : fallback;

/**
 * Runs `load` when `key` changes or `reload` is called. An answer that arrives after a newer
 * request started is dropped, so a slow answer never overwrites a fresh one.
 */
const useLoad = <T>(
  load: () => Promise<T>,
  key: string,
  fallback: string
): Load<T> => {
  const [version, setVersion] = useState(0);
  const request = `${key}\u0000${String(version)}`;
  const [state, setState] = useState<{
    for: string | null;
    data: T | null;
    error: string | null;
  }>({ for: null, data: null, error: null });
  const loadRef = useRef(load);
  useLayoutEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let isCurrent = true;
    loadRef.current().then(
      (data) => {
        if (isCurrent) setState({ for: request, data, error: null });
      },
      (error: unknown) => {
        if (isCurrent)
          setState((current) => ({
            for: request,
            data: current.data,
            error: messageOf(error, fallback),
          }));
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [request, fallback]);

  const reload = useCallback(() => {
    setVersion((current) => current + 1);
  }, []);

  return {
    data: state.data,
    error: state.error,
    isLoading: state.for !== request,
    reload,
  };
};

export type { Load };
export { messageOf, useLoad };
