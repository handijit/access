import { UiProvider } from "@handijitcom/ui";
import type { UiLabels } from "@handijitcom/ui";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { RenderResult } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { vi } from "vitest";

import { createAccessSession } from "../../lib/index";
import type { AccessClient, AccessSession } from "../../lib/index";
import { AccessProvider } from "../../lib/react";
import type { AccessProviderProps } from "../../lib/react";
import { DIMENSIONS, openWithUsers, PERMISSIONS } from "./db";

/** The Turkish words ui's components need, given once as a program does. */
const UI_LABELS: UiLabels = {
  close: "Kapat",
  notifications: "Bildirimler",
  cancel: "Vazgeç",
  submit: "Kaydet",
  loading: "Yükleniyor",
  required: "(zorunlu)",
  selectPlaceholder: "Seçiniz",
  locale: "tr",
  currency: "₺",
  steps: { completed: "tamamlandı", current: "şu an", upcoming: "sırada" },
};

type Program = ReturnType<typeof openWithUsers> & {
  client: AccessClient;
  session: AccessSession;
};

/**
 * A file with users and the client a page gets over the bridge, as a host builds it: every
 * method the store's or the session's of the same name, made async.
 */
const openProgram = (
  options: Parameters<typeof openWithUsers>[0] = {}
): Program => {
  const opened = openWithUsers(options);
  const { store } = opened;
  const session = createAccessSession({
    calls: {
      verify: store.signIn,
      load: store.session,
      open: store.opening.verify,
    },
    permissions: PERMISSIONS,
    dimensions: DIMENSIONS,
  });
  const client: AccessClient = {
    session: {
      status: async () => {
        await session.refresh();
        return session.status();
      },
      signIn: (input) => session.signIn(input),
      signOut: async () => session.signOut(),
      unlock: (secret) => session.unlock(secret),
      openProgram: (password) => session.openProgram(password),
      claimSecret: async (input) => store.claimSecret(input),
      recoveryAdmins: async () => store.recovery.status().admins,
      recover: async (input) => store.recovery.recover(input),
    },
    users: {
      list: async () => store.users.list(),
      save: async (input) => store.users.save(input),
      remove: async (id, version) => store.users.remove(id, version),
      setScopes: async (id, assignments) =>
        store.users.setScopes(id, assignments),
    },
    roles: {
      list: async () => store.roles.list(),
      save: async (input) => store.roles.save(input),
      remove: async (id, version) => store.roles.remove(id, version),
    },
    units: {
      list: async (kind) => store.units.list(kind),
      save: async (input) => store.units.save(input),
      remove: async (id, version) => store.units.remove(id, version),
    },
    periods: {
      list: async () => store.periods.list(),
      lock: async (input) => store.periods.lock(input),
      unlock: async (domain, version) => store.periods.unlock(domain, version),
    },
    recovery: { create: async (input) => store.recovery.create(input) },
    audit: {
      list: async (filter) => store.audit.list(filter),
      tables: async () => store.audit.tables(),
      verify: async () => store.audit.verify(),
    },
    adminPassword: {
      verify: async (input) => store.adminPassword.verify(input),
    },
  };
  return { ...opened, client, session };
};

/** jsdom lays nothing out: the tables' size is given here so their rows are drawn. */
const stubLayout = (): void => {
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(800);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1400);
};

/** Renders inside ui's provider and the access provider with the program's registries. */
const renderAccess = (
  ui: ReactElement,
  client: AccessClient,
  props: Partial<Omit<AccessProviderProps, "client" | "children">> = {}
): RenderResult => {
  const Wrapper = ({ children }: { children: ReactNode }): ReactElement => (
    <UiProvider labels={UI_LABELS}>
      <AccessProvider
        client={client}
        permissions={PERMISSIONS}
        dimensions={DIMENSIONS}
        timeZone="Europe/Istanbul"
        {...props}
      >
        <main>{children}</main>
      </AccessProvider>
    </UiProvider>
  );
  return render(ui, { wrapper: Wrapper });
};

/** Lets the pending answers of the fake bridge land. */
const settle = async (): Promise<void> => {
  await act(async () => {
    for (let round = 0; round < 5; round += 1) await Promise.resolve();
  });
};

/** Types into the field labelled `label`. */
const type = (label: string | RegExp, value: string): void => {
  fireEvent.change(
    screen.getByLabelText(label, { selector: "input, textarea" }),
    { target: { value } }
  );
};

/** Clicks the button named `name` (within `root` when given) and lets the answers land. */
const press = async (
  name: string | RegExp,
  root: HTMLElement = document.body
): Promise<void> => {
  fireEvent.click(within(root).getByRole("button", { name }));
  await settle();
};

/** Picks `option` in the select whose name starts with `label`. */
const choose = async (
  label: string,
  option: string | RegExp
): Promise<void> => {
  fireEvent.click(
    screen.getByRole("combobox", { name: new RegExp(`^${label}`) })
  );
  await settle();
  fireEvent.click(screen.getByRole("option", { name: option }));
  await settle();
};

/** The dialog opened last (a confirmation over a window is the last). */
const dialog = (): HTMLElement =>
  screen.getAllByRole("dialog").at(-1) as HTMLElement;

export {
  choose,
  dialog,
  openProgram,
  press,
  renderAccess,
  settle,
  stubLayout,
  type,
  UI_LABELS,
};
