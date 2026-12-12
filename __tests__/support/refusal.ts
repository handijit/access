import { isAccessError } from "../../lib/index";

/** What an `AccessError` thrown by `run` says: its code, sentence, fields and details. */
const refusal = (
  run: () => unknown
): {
  code: string;
  message: string;
  fields: string[];
  details: Record<string, unknown>;
} => {
  try {
    run();
  } catch (error) {
    if (isAccessError(error))
      return {
        code: error.code,
        message: error.message,
        fields: error.fields.map((field) => field.field),
        details: { ...error.details },
      };
    throw error;
  }
  throw new Error("expected an AccessError");
};

export { refusal };
