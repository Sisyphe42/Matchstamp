import type { Connect } from "vite";
import packageInfo from "../package.json" with { type: "json" };
import { approvedServices } from "../plugins/localServices";

export function localServices(
  active?: ReadonlySet<string>,
): Connect.NextHandleFunction {
  const selected = new Set(packageInfo.distribution.plugins);
  const handlers = approvedServices.filter(({ id }) => selected.has(id));
  const initialized = new Map<string, Connect.NextHandleFunction>();
  return (req, res, next) => {
    let index = 0;
    const dispatch: Connect.NextFunction = (error) => {
      if (error) return next(error);
      while (index < handlers.length) {
        const { id, create } = handlers[index++];
        if (active && !active.has(id)) continue;
        const handle = initialized.get(id) ?? create();
        initialized.set(id, handle);
        return handle(req, res, dispatch);
      }
      return next();
    };
    return dispatch();
  };
}
