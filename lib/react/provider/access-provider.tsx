import {
  DEFAULT_TIME_ZONE,
  formatDateTime,
  formatDay,
} from "@handijitcom/app-kit";
import { defineScopeDimensions } from "@handijitcom/access";
import type {
  AccessClient,
  PermissionRegistry,
  ScopeRegistry,
} from "@handijitcom/access";
import type { ReactElement, ReactNode } from "react";
import { createContext, useContext, useMemo } from "react";

import type { AccessScreenTexts } from "./access-texts";
import { useAccessTexts } from "./access-texts";

/** A record a user can be limited to, as the scope editor offers it. */
type ScopeOption = { id: string; label: string };

/** Props of `AccessProvider`. */
type AccessProviderProps = {
  /** The session and the store as the page reaches them (over the preload bridge). */
  client: AccessClient;
  /** Every permission of the program, for the role editor. */
  permissions: PermissionRegistry;
  /** The scope dimensions of the program, for the scope editor, the roles and the units. */
  dimensions?: ScopeRegistry;
  /**
   * The records of a dimension another package owns (warehouses, instructors, treasury
   * accounts), for the scope editor. The units access keeps come from the client.
   */
  scopeOptions?: (dimension: string) => Promise<ScopeOption[]>;
  /** The period lock's domains in the user's words (`{ value: "kasa", label: "Kasa" }`). */
  domains?: readonly { value: string; label: string }[];
  /** A table's name in the user's words, for the audit screen; the name itself by default. */
  tableLabel?: (table: string) => string;
  /** An event's name in the user's words (`access.sign_in`); the type itself by default. */
  eventLabel?: (event: string) => string;
  /** The company's time zone, where instants and days are shown. Default `Europe/Istanbul`. */
  timeZone?: string;
  children: ReactNode;
};

/** What every screen of the package reads from the provider. */
type AccessContextValue = Required<
  Omit<AccessProviderProps, "children" | "scopeOptions">
> & {
  scopeOptions: ((dimension: string) => Promise<ScopeOption[]>) | null;
  texts: AccessScreenTexts;
  /** An instant as "12.11.2026 14:05" in the company's time zone. */
  dateTime: (instant: string) => string;
  /** A day `YYYY-MM-DD` as "12.11.2026". */
  day: (day: string) => string;
};

type AccessState = Omit<AccessContextValue, "texts">;

const AccessContext = createContext<AccessState | null>(null);

const NO_DIMENSIONS: ScopeRegistry = /* @__PURE__ */ defineScopeDimensions([]);
const same = (value: string): string => value;

/**
 * Gives the access screens their client, the program's permissions and scope dimensions, the
 * names of its records and the company's time zone. The words come from the nearest
 * `AccessTextsProvider` (anywhere above the screens).
 */
const AccessProvider = ({
  client,
  permissions,
  dimensions = NO_DIMENSIONS,
  scopeOptions,
  domains = [],
  tableLabel = same,
  eventLabel = same,
  timeZone = DEFAULT_TIME_ZONE,
  children,
}: AccessProviderProps): ReactElement => {
  const value = useMemo(
    (): AccessState => ({
      client,
      permissions,
      dimensions,
      scopeOptions: scopeOptions ?? null,
      domains,
      tableLabel,
      eventLabel,
      timeZone,
      dateTime: (instant) => formatDateTime(instant, { timeZone }),
      day: (day) => formatDay(day),
    }),
    [
      client,
      permissions,
      dimensions,
      scopeOptions,
      domains,
      tableLabel,
      eventLabel,
      timeZone,
    ]
  );
  return <AccessContext value={value}>{children}</AccessContext>;
};

/** The provider's value with the nearest words; throws outside `AccessProvider`. */
const useAccess = (): AccessContextValue => {
  const state = useContext(AccessContext);
  const texts = useAccessTexts();
  if (state === null)
    throw new TypeError(
      "useAccess: wrap the access screens in <AccessProvider>"
    );
  return { ...state, texts };
};

export type { AccessContextValue, AccessProviderProps, ScopeOption };
export { AccessProvider, useAccess };
