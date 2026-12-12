import { ACCESS_UNIT_TYPE } from "@handijitcom/access";
import { Alert, Checkbox } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useEffect, useState } from "react";

import type { ScopeOption } from "../provider/access-provider";
import { useAccess } from "../provider/access-provider";
import { messageOf } from "../provider/use-load";

/** Props of `ScopeEditor`. */
type ScopeEditorProps = {
  /** Per dimension the ids chosen. */
  value: Readonly<Record<string, readonly string[]>>;
  onChange: (next: Record<string, string[]>) => void;
};

/**
 * The records of each scope dimension a user is limited to, as checkboxes: the units access
 * keeps (active ones, and any already chosen) and the records the host offers for the others.
 */
const ScopeEditor = ({ value, onChange }: ScopeEditorProps): ReactElement => {
  const { client, dimensions, scopeOptions, texts } = useAccess();
  const [options, setOptions] = useState<Record<string, ScopeOption[]>>({});
  const [error, setError] = useState<string | null>(null);
  // The ids chosen when the editor opened decide which passive units are still offered.
  const [initial] = useState(value);

  useEffect(() => {
    let isCurrent = true;
    Promise.all(
      dimensions.list().map(async (dimension) => {
        if (dimension.valueType === ACCESS_UNIT_TYPE) {
          const units = await client.units.list(dimension.key);
          return [
            dimension.key,
            units.map((unit) => ({
              id: unit.id,
              label: unit.name,
              status: unit.status,
            })),
          ] as const;
        }
        const offered =
          scopeOptions === null ? [] : await scopeOptions(dimension.key);
        return [
          dimension.key,
          offered.map((option) => ({ ...option, status: "active" })),
        ] as const;
      })
    ).then(
      (loaded) => {
        if (!isCurrent) return;
        setOptions(
          Object.fromEntries(
            loaded.map(([key, list]) => [
              key,
              list
                .filter(
                  (option) =>
                    option.status === "active" ||
                    (initial[key] ?? []).includes(option.id)
                )
                .map(({ id, label }) => ({ id, label })),
            ])
          )
        );
      },
      (caught: unknown) => {
        if (isCurrent) setError(messageOf(caught, texts.common.loadFailed));
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [client, dimensions, scopeOptions, texts, initial]);

  const toggle = (dimension: string, id: string, isOn: boolean): void => {
    const chosen = new Set(value[dimension] ?? []);
    if (isOn) chosen.add(id);
    else chosen.delete(id);
    onChange({
      ...Object.fromEntries(
        Object.entries(value).map(([key, ids]) => [key, [...ids]])
      ),
      [dimension]: [...chosen],
    });
  };

  return (
    <div className="hd-access-form">
      {error !== null && <Alert tone="danger">{error}</Alert>}
      {dimensions.list().map((dimension) => (
        <fieldset key={dimension.key} className="hd-access-choices">
          <legend>{dimension.label}</legend>
          {(options[dimension.key] ?? []).map((option) => (
            <Checkbox
              key={option.id}
              label={option.label}
              checked={(value[dimension.key] ?? []).includes(option.id)}
              onChange={(event) =>
                toggle(dimension.key, option.id, event.target.checked)
              }
            />
          ))}
        </fieldset>
      ))}
    </div>
  );
};

export type { ScopeEditorProps };
export { ScopeEditor };
