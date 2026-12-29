import type { Choice } from "../../shared/choices";
import type { Json } from "../../shared/types";
import SelectionField from "./SelectionField";

type Props = {
  value: Json;
  options: Choice[];
  name: string;
  label: string;
  disabled?: boolean;
  hint?: string;
  createOption?: (title: string) => Promise<Choice>;
  createHint?: string;
  unsavedValues?: string[];
  compact?: boolean | 'toolbar';
  inlineAction?: boolean;
  icon?: string;
  onChange(value: Json): void;
};

export default function ChoiceSelect(props: Props) {
  return <SelectionField {...props} multiple createLabel="创建并选中「{title}」" />;
}
