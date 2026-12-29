/** Choices under a heading of the dropdown. */
export interface SettingOptionGroup<T extends string | number = string> {
  readonly label: string;
  readonly options: readonly SettingOption<T>[];
}

/** A choice in a setting's dropdown. */
export interface SettingOption<T extends string | number = string> {
  readonly label: string;
  readonly value: T;
}
