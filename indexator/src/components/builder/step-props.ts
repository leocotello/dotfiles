import type { Dispatch } from "react";

import type { BuilderAction, BuilderState } from "./state";
import type { BuilderReference } from "./types";

/** What every step of the wizard receives. */
export interface StepProps {
  state: BuilderState;
  dispatch: Dispatch<BuilderAction>;
  reference: BuilderReference;
  /** Show every validation message, not only those of fields already left (after a blocked Continue). */
  showErrors: boolean;
}
